import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TextInput,
    TouchableOpacity,
    RefreshControl,
    ActivityIndicator,
    StatusBar,
    Modal,
    Animated,
    Pressable,
    ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import Navbar from "../../components/Navbar";
import { AuthContext } from "../../context/AuthContext";
import { BASE_URL, processResponse } from "../../config";
import { hp, wp } from "../../lib/responsive";

const PAGE_LIMIT = 10;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const formatDate = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} · ${h % 12 || 12}:${m} ${h >= 12 ? "PM" : "AM"}`;
};

const parseSnapshot = (raw) => {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

const getRewardInfo = (item) => {
    const snap = parseSnapshot(item.reward_snapshot);
    const actual = snap?.actualReward;
    const isPoints = actual?.type === "points";
    const label =
        snap?.details?.prizeLabel ?? snap?.segment?.label ?? item.inventory_name ?? item.campaign_name ?? "Reward";
    // reward_config is a JSON string inside the snapshot (fallback source)
    let cfg = snap?.segment?.reward_config;
    if (typeof cfg === "string") {
        try {
            cfg = JSON.parse(cfg);
        } catch {
            cfg = null;
        }
    }
    const quantity = actual?.inventory?.quantity ?? cfg?.quantity ?? null;

    return { isPoints, label, points: isPoints ? actual?.amount : null, quantity };
};

const dedupe = (arr) => {
    const seen = new Set();
    return arr.filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
};

const DetailRow = ({ label, value, selectable = false }) => (
    <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} selectable={selectable}>{value || "—"}</Text>
    </View>
);

const RewardDetailsModal = ({ visible, onClose, item, detail, loading }) => {
    const anim = useRef(new Animated.Value(0)).current;
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        if (visible) {
            setMounted(true);
            Animated.timing(anim, { toValue: 1, duration: 260, useNativeDriver: true }).start();
        } else {
            Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => {
                if (finished) setMounted(false);
            });
        }
    }, [visible, anim]);

    if (!item) return null;

    const d = detail ?? item;
    const info = getRewardInfo(d);
    const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [hp(100), 0] });

    return (
        <Modal transparent visible={mounted} animationType="none" statusBarTranslucent onRequestClose={onClose}>
            <View style={styles.modalRoot}>
                <Animated.View style={[styles.backdrop, { opacity: anim }]}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
                </Animated.View>

                <Animated.View style={[styles.modalSheet, { transform: [{ translateY }] }]}>
                    <View style={styles.handle} />

                    <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
                        <View style={styles.sheetHeader}>
                            <View style={styles.iconCircle}>
                                <Ionicons name={info.isPoints ? "star" : "gift"} size={wp(5)} color="#E0B820" />
                            </View>
                            <Text style={styles.sheetTitle} numberOfLines={2}>
                                {info.label}
                                {!info.isPoints && info.quantity != null && (
                                    <Text style={styles.prizeQty}> × {info.quantity}</Text>
                                )}
                            </Text>
                            <TouchableOpacity style={styles.closeBtn} onPress={onClose} hitSlop={10}>
                                <Ionicons name="close" size={wp(5)} color="#6B7280" />
                            </TouchableOpacity>
                        </View>

                        {info.isPoints ? (
                            <View style={styles.pointsBox}>
                                <Text style={styles.pointsText}>+{info.points} points added to your account</Text>
                            </View>
                        ) : d.coupon_code ? (
                            <View style={styles.sheetCoupon}>
                                <Text style={styles.couponLabel}>COUPON CODE</Text>
                                <Text style={styles.sheetCouponCode} selectable>{d.coupon_code}</Text>
                                {!!d.station_name && (
                                    <Text style={styles.sheetCouponHint}>Present this code at {d.station_name}</Text>
                                )}
                            </View>
                        ) : null}

                        <View style={styles.detailsBox}>
                            {loading ? (
                                <ActivityIndicator size="small" color="#E0B820" style={styles.detailsLoading} />
                            ) : (
                                    <>
                                        <DetailRow label="Campaign" value={d.campaign_name} />
                                        <DetailRow label="Prize" value={info.label} />
                                        {info.isPoints ? (
                                            <DetailRow label="Points" value={`+${info.points}`} />
                                        ) : (
                                            <DetailRow label="Quantity" value={info.quantity != null ? String(info.quantity) : null} />
                                        )}
                                        <DetailRow label="Claim Station" value={d.station_name} />
                                        <DetailRow label="Date Issued" value={formatDate(d.issued_at ?? d.created_at)} />
                                    </>
                            )}
                        </View>

                        <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85}>
                            <Text style={styles.doneText}>Close</Text>
                        </TouchableOpacity>
                    </ScrollView>
                </Animated.View>
            </View>
        </Modal>
    );
};

export default function MyRewardsScreen() {
    const { userInfo } = useContext(AuthContext);

    const [items, setItems] = useState([]);
    const [total, setTotal] = useState(0);
    const [hasNext, setHasNext] = useState(false);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(false);
    const [search, setSearch] = useState("");
    const [selected, setSelected] = useState(null);
    const [modalVisible, setModalVisible] = useState(false);
    const [detailsById, setDetailsById] = useState({});
    const [loadingById, setLoadingById] = useState({});

    const pageRef = useRef(1);
    const searchRef = useRef("");
    const requestId = useRef(0);
    const loadingMoreRef = useRef(false);
    const firstRun = useRef(true);

    const loadPage = useCallback(
        async (page, searchTerm) => {
            const reqId = ++requestId.current;
            try {
                const query = `page=${page}&limit=${PAGE_LIMIT}${searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : ""}`;
                const res = await fetch(`${BASE_URL}customer/my-promotion-redemptions?${query}`, {
                    method: "GET",
                    headers: {
                        Accept: "application/json",
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${userInfo?.token}`,
                    },
                }).then(processResponse);

                // console.log(`My Rewards response (page ${page}):`, JSON.stringify(res, null, 2));

                if (reqId !== requestId.current) return;

                const list = res?.data?.data;
                const pg = res?.data?.pagination;
                if (res.statusCode === 200 && Array.isArray(list)) {
                    setItems((prev) => (page === 1 ? list : dedupe([...prev, ...list])));
                    pageRef.current = pg?.page ?? page;
                    setHasNext(!!pg?.hasNextPage);
                    setTotal(pg?.total ?? list.length);
                    setError(false);
                } else if (page === 1) {
                    setError(true);
                }
            } catch (e) {
                console.error("My Rewards fetch error:", e);
                if (reqId === requestId.current && page === 1) setError(true);
            } finally {
                if (reqId === requestId.current) {
                    setLoading(false);
                    setLoadingMore(false);
                    loadingMoreRef.current = false;
                }
            }
        },
        [userInfo?.token]
    );

    // Refresh page 1 every time the screen is focused
    useFocusEffect(
        useCallback(() => {
            loadPage(1, searchRef.current);
        }, [loadPage])
    );

    // Debounced search
    useEffect(() => {
        if (firstRun.current) {
            firstRun.current = false;
            return;
        }
        const t = setTimeout(() => {
            searchRef.current = search.trim();
            setLoading(true);
            loadPage(1, searchRef.current);
        }, 400);
        return () => clearTimeout(t);
    }, [search, loadPage]);

    const fetchRewardDetails = useCallback(
        async (id) => {
            setLoadingById((prev) => ({ ...prev, [id]: true }));
            try {
                const res = await fetch(`${BASE_URL}customer/my-promotion-redemptions-by-id/${id}`, {
                    method: "GET",
                    headers: {
                        Accept: "application/json",
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${userInfo?.token}`,
                    },
                }).then(processResponse);

                const record = res?.data?.data;
                if (res.statusCode === 200 && record && !Array.isArray(record)) {
                    setDetailsById((prev) => ({ ...prev, [id]: record }));
                }
            } catch (e) {
                console.error("Reward details fetch error:", e);
            } finally {
                setLoadingById((prev) => ({ ...prev, [id]: false }));
            }
        },
        [userInfo?.token]
    );

    const openDetails = (item) => {
        setSelected(item);
        setModalVisible(true);
        if (!detailsById[item.id]) fetchRewardDetails(item.id);
    };

    const closeDetails = () => setModalVisible(false);

    const onRefresh = async () => {
        setDetailsById({});
        setRefreshing(true);
        await loadPage(1, searchRef.current);
        setRefreshing(false);
    };

    const onEndReached = () => {
        if (loadingMoreRef.current || loading || refreshing || !hasNext) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
        loadPage(pageRef.current + 1, searchRef.current);
    };

    const renderItem = ({ item }) => {
        const { isPoints, label, points, quantity } = getRewardInfo(item);

        return (
            <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => openDetails(item)}>
                <View style={styles.cardTop}>
                    <View style={styles.iconCircle}>
                        <Ionicons name={isPoints ? "star" : "gift"} size={wp(5)} color="#E0B820" />
                    </View>
                    <View style={styles.cardTitleWrap}>
                        <Text style={styles.prize} numberOfLines={2}>
                            {label}
                            {!isPoints && quantity != null && (
                                <Text style={styles.prizeQty}> × {quantity}</Text>
                            )}
                        </Text>
                        <Text style={styles.campaign} numberOfLines={1}>{item.campaign_name}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={wp(5)} color="#9CA3AF" />
                </View>

                {isPoints ? (
                    <View style={styles.pointsBox}>
                        <Text style={styles.pointsText}>+{points} points added to your account</Text>
                    </View>
                ) : item.coupon_code ? (
                    <View style={styles.couponBox}>
                        <Text style={styles.couponLabel}>COUPON CODE</Text>
                        <Text style={styles.couponCode}>{item.coupon_code}</Text>
                    </View>
                ) : null}

                <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={wp(4)} color="#9CA3AF" />
                    <Text style={styles.metaText} numberOfLines={1}>{item.station_name || "—"}</Text>
                </View>
                <View style={styles.metaRow}>
                    <Ionicons name="time-outline" size={wp(4)} color="#9CA3AF" />
                    <Text style={styles.metaText}>{formatDate(item.issued_at ?? item.created_at)}</Text>
                </View>

            </TouchableOpacity>
        );
    };

    const renderEmpty = () => {
        if (loading) return <ActivityIndicator size="large" color="#E0B820" style={{ marginTop: hp(5) }} />;
        if (error) {
            return (
                <View style={styles.emptyWrap}>
                    <Ionicons name="cloud-offline-outline" size={wp(14)} color="#CCC" />
                    <Text style={styles.emptyTitle}>Couldn't load rewards</Text>
                    <TouchableOpacity
                        style={styles.retryBtn}
                        onPress={() => {
                            setLoading(true);
                            loadPage(1, searchRef.current);
                        }}
                    >
                        <Text style={styles.retryText}>Try again</Text>
                    </TouchableOpacity>
                </View>
            );
        }
        return (
            <View style={styles.emptyWrap}>
                <Ionicons name="gift-outline" size={wp(14)} color="#CCC" />
                <Text style={styles.emptyTitle}>{searchRef.current ? "No matching rewards" : "No rewards yet"}</Text>
                <Text style={styles.emptySub}>
                    {searchRef.current ? "Try a different search." : "Spin the wheel or claim a promo to get started."}
                </Text>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />
            <Navbar />
            <View style={styles.sheet}>
                <FlatList
                    data={items}
                    keyExtractor={(it) => String(it.id)}
                    renderItem={renderItem}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    contentContainerStyle={styles.scrollContent}
                    onEndReached={onEndReached}
                    onEndReachedThreshold={0.4}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E0B820" colors={["#E0B820"]} />
                    }
                    ListHeaderComponent={
                        <View>
                            <Text style={styles.title}>My Rewards</Text>
                            <View style={styles.underline} />
                            <View style={styles.searchBox}>
                                <Ionicons name="search-outline" size={wp(4.5)} color="#9CA3AF" />
                                <TextInput
                                    style={styles.searchInput}
                                    value={search}
                                    onChangeText={setSearch}
                                    placeholder="Search rewards or coupon code"
                                    placeholderTextColor="#9CA3AF"
                                    returnKeyType="search"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                />
                                {search.length > 0 && (
                                    <TouchableOpacity onPress={() => setSearch("")} hitSlop={10}>
                                        <Ionicons name="close-circle" size={wp(4.5)} color="#9CA3AF" />
                                    </TouchableOpacity>
                                )}
                            </View>
                            {!loading && !error && items.length > 0 && (
                                <Text style={styles.countText}>{total} {total === 1 ? "reward" : "rewards"}</Text>
                            )}
                        </View>
                    }
                    ListEmptyComponent={renderEmpty}
                    ListFooterComponent={
                        loadingMore ? <ActivityIndicator color="#E0B820" style={{ marginVertical: hp(2) }} /> : null
                    }
                />
            </View>

            <RewardDetailsModal
                visible={modalVisible}
                onClose={closeDetails}
                item={selected}
                detail={selected ? detailsById[selected.id] ?? selected : null}
                loading={!!selected && !!loadingById[selected.id] && !detailsById[selected.id]}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: "#0F1117" },
    sheet: {
        flex: 1,
        backgroundColor: "#F7F8FC",
        borderTopLeftRadius: wp(6),
        borderTopRightRadius: wp(6),
        marginTop: -hp(3),
        paddingTop: hp(1.5),
        overflow: "hidden",
    },
    scrollContent: { paddingHorizontal: wp(4.5), paddingBottom: hp(12) },
    title: { fontSize: wp(7), fontWeight: "800", color: "#0F1117", letterSpacing: -0.5, marginTop: hp(0.5) },
    underline: {
        width: wp(8),
        height: hp(0.4),
        backgroundColor: "#E0B820",
        borderRadius: 99,
        marginTop: hp(0.6),
        marginBottom: hp(2),
    },

    searchBox: {
        flexDirection: "row",
        alignItems: "center",
        gap: wp(2),
        backgroundColor: "#fff",
        borderRadius: wp(3),
        paddingHorizontal: wp(3.5),
        height: hp(6),
        borderWidth: 1,
        borderColor: "#F3F4F6",
    },
    searchInput: { flex: 1, fontSize: wp(3.6), color: "#111827", paddingVertical: 0 },
    countText: { fontSize: wp(3), color: "#9CA3AF", fontWeight: "600", marginTop: hp(1.5), marginBottom: hp(0.5) },

    card: {
        backgroundColor: "#fff",
        borderRadius: wp(4),
        padding: wp(4),
        marginTop: hp(1.5),
        gap: hp(1),
        shadowColor: "#0F1117",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
        elevation: 3,
    },
    cardTop: { flexDirection: "row", alignItems: "center", gap: wp(3) },
    iconCircle: {
        width: wp(11),
        height: wp(11),
        borderRadius: wp(5.5),
        backgroundColor: "#FFF6D6",
        alignItems: "center",
        justifyContent: "center",
    },
    cardTitleWrap: { flex: 1 },
    prize: { fontSize: wp(4), fontWeight: "700", color: "#111827" },
    prizeQty: { color: "#8A6D00", fontWeight: "800" },
    campaign: { fontSize: wp(3), color: "#9CA3AF", marginTop: 2 },

    couponBox: {
        alignItems: "center",
        paddingVertical: hp(1.2),
        backgroundColor: "#FFFDF3",
        borderRadius: wp(3),
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: "#E0B820",
    },
    couponLabel: { fontSize: wp(2.8), fontWeight: "700", color: "#8A6D00", letterSpacing: 1 },
    couponCode: { fontSize: wp(5.5), fontWeight: "900", color: "#2B1B00", letterSpacing: 2, marginTop: 2 },
    pointsBox: { paddingVertical: hp(1.2), alignItems: "center", backgroundColor: "#FFFDF3", borderRadius: wp(3) },
    pointsText: { fontSize: wp(3.6), fontWeight: "700", color: "#2B1B00" },

    metaRow: { flexDirection: "row", alignItems: "center", gap: wp(2) },
    metaText: { flex: 1, fontSize: wp(3.2), color: "#6B7280" },

    detailsBox: {
        backgroundColor: "#F9FAFB",
        borderRadius: wp(3),
        paddingHorizontal: wp(3.5),
        paddingVertical: hp(1),
        gap: hp(1),
    },
    detailsLoading: { paddingVertical: hp(1) },
    detailRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: wp(3),
    },
    detailLabel: { fontSize: wp(3), color: "#9CA3AF", fontWeight: "600", flexShrink: 0 },
    detailValue: { flex: 1, fontSize: wp(3.2), color: "#111827", fontWeight: "600", textAlign: "right" },

    // ── Modal ──
    modalRoot: { flex: 1, justifyContent: "flex-end" },
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.5)" },
    modalSheet: {
        backgroundColor: "#fff",
        borderTopLeftRadius: wp(6),
        borderTopRightRadius: wp(6),
        maxHeight: hp(85),
        paddingHorizontal: wp(5),
        paddingTop: hp(1.2),
        paddingBottom: hp(3),
    },
    handle: {
        alignSelf: "center",
        width: wp(10),
        height: hp(0.5),
        borderRadius: 99,
        backgroundColor: "#E5E7EB",
        marginBottom: hp(1.5),
    },
    sheetHeader: { flexDirection: "row", alignItems: "center", gap: wp(3), marginBottom: hp(2) },
    sheetTitle: { flex: 1, fontSize: wp(4.6), fontWeight: "800", color: "#111827" },
    closeBtn: {
        width: wp(9),
        height: wp(9),
        borderRadius: wp(3),
        backgroundColor: "#F3F4F6",
        alignItems: "center",
        justifyContent: "center",
    },
    sheetCoupon: {
        alignItems: "center",
        paddingVertical: hp(2),
        paddingHorizontal: wp(3),
        backgroundColor: "#FFFDF3",
        borderRadius: wp(4),
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: "#E0B820",
        marginBottom: hp(1.5),
    },
    sheetCouponCode: { fontSize: wp(8), fontWeight: "900", color: "#2B1B00", letterSpacing: 3, marginTop: hp(0.5) },
    sheetCouponHint: { fontSize: wp(3.2), color: "#666", marginTop: hp(0.8), textAlign: "center" },
    doneBtn: {
        marginTop: hp(2),
        height: hp(6.5),
        borderRadius: wp(3.5),
        backgroundColor: "#3A2E00",
        alignItems: "center",
        justifyContent: "center",
    },
    doneText: { fontSize: wp(4), fontWeight: "800", color: "#F5D45E" },

    emptyWrap: { alignItems: "center", paddingVertical: hp(8), gap: hp(0.8) },
    emptyTitle: { fontSize: wp(4.5), fontWeight: "600", color: "#666", marginTop: hp(1) },
    emptySub: { fontSize: wp(3.3), color: "#999", textAlign: "center" },
    retryBtn: {
        marginTop: hp(1),
        backgroundColor: "#3A2E00",
        paddingHorizontal: wp(6),
        paddingVertical: hp(1.2),
        borderRadius: wp(3),
    },
    retryText: { color: "#F5D45E", fontWeight: "700" },
});