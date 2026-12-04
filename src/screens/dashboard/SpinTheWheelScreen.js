import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ActivityIndicator,
    Animated,
    Easing,
    Dimensions,
    StatusBar,
    ScrollView,
    Alert,
} from "react-native";
import Svg, { G, Path, Circle, Polygon, Rect, Text as SvgText } from "react-native-svg";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { AuthContext } from "../../context/AuthContext";
import { PointsDetailContext } from "../../context/PointsDetails";
import { BASE_URL, processResponse } from "../../config";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ConfettiCannon from "react-native-confetti-cannon";
import SpecificStation from "./redemption/SpecificStation";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const isSmallDevice = SCREEN_WIDTH < 375;
const isMediumDevice = SCREEN_WIDTH >= 375 && SCREEN_WIDTH < 414;
const scale = (size) => {
    if (isSmallDevice) return size * 0.9;
    if (isMediumDevice) return size;
    return size * 1.05;
};

// Where the "View Reward" button goes.
const VIEW_REWARD_ROUTE = "MyRewards";

// ─── Wheel geometry ───────────────────────────────────────────────────────
const SIZE = 300; // SVG viewBox
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 140;
const LABEL_INSET = 12;
const TEXT_R = R * 0.62;
const HUB_CLEAR = 38;

const WHEEL_SIZE = Math.min(SCREEN_WIDTH - scale(90), 320);
const RIM = 14;
const RIM_RING = 3;
const OUTER_SIZE = WHEEL_SIZE + RIM * 2;
const HUB_SIZE = scale(66);
const BULBS = 16;
const BULB_SIZE = 7;

const SPIN_DURATION = 5000;
const FULL_SPINS = 6;

const FALLBACK_COLORS = ["#E0B820", "#3A2E00", "#F5D45E", "#8A6D00"];

const BULB_POSITIONS = Array.from({ length: BULBS }, (_, i) => {
    const a = ((i * 360) / BULBS) * (Math.PI / 180);
    const r = (WHEEL_SIZE / 2 + RIM_RING + OUTER_SIZE / 2) / 2;
    return {
        left: OUTER_SIZE / 2 + r * Math.cos(a) - BULB_SIZE / 2,
        top: OUTER_SIZE / 2 + r * Math.sin(a) - BULB_SIZE / 2,
    };
});

const polar = (angleDeg, radius) => {
    const rad = (angleDeg * Math.PI) / 180;
    return [CX + radius * Math.cos(rad), CY + radius * Math.sin(rad)];
};

// Dark text on light slices, white text on dark slices.
function textColorFor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return "#111827";
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.5 ? "#111827" : "#FFFFFF";
}

function GiftGlyph({ cx, cy, color }) {
    return (
        <G stroke={color} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <Rect x={cx - 7} y={cy - 1} width={14} height={9} rx={1.5} />
            <Rect x={cx - 8.5} y={cy - 4.5} width={17} height={3.5} rx={1.5} />
            <Path d={`M ${cx} ${cy - 4.5} L ${cx} ${cy + 8}`} />
            <Path d={`M ${cx} ${cy - 4.5} C ${cx - 1} ${cy - 10} ${cx - 8} ${cy - 10} ${cx - 5} ${cy - 4.5}`} />
            <Path d={`M ${cx} ${cy - 4.5} C ${cx + 1} ${cy - 10} ${cx + 8} ${cy - 10} ${cx + 5} ${cy - 4.5}`} />
        </G>
    );
}

function normalizeSegments(raw) {
    return (Array.isArray(raw) ? raw : []).map((s, i) => ({
        id: s?.id ?? i,
        serverId: s?.id ?? null,
        label: String(s?.label ?? s?.name ?? "").trim() || `Prize ${i + 1}`,
        color: s?.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length],
    }));
}

// One slice per prize (no repetition).
function buildSlices(segments) {
    return segments.map((s, i) => ({ ...s, key: `${s.id}-0`, sourceIndex: i }));
}

// Word-wrap a label into at most `maxLines` lines of `maxChars` characters.
function wrapLabel(label, maxChars, maxLines = 2) {
    const lines = [];
    let cur = "";
    label.split(/\s+/).forEach((word) => {
        const next = cur ? `${cur} ${word}` : word;
        if (next.length <= maxChars) cur = next;
        else {
            if (cur) lines.push(cur);
            cur = word;
        }
    });
    if (cur) lines.push(cur);

    const out = lines.slice(0, maxLines).map((l) =>
        l.length > maxChars ? `${l.slice(0, maxChars - 1)}…` : l
    );
    if (lines.length > maxLines) out[maxLines - 1] = `${out[maxLines - 1].replace(/…$/, "")}…`;
    return out;
}

function PartyIcon() {
    const pop = useRef(new Animated.Value(0)).current;
    const wiggle = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        Animated.spring(pop, {
            toValue: 1,
            friction: 4,
            tension: 90,
            useNativeDriver: true,
        }).start();

        const ease = Easing.inOut(Easing.quad);
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(wiggle, { toValue: 1, duration: 350, easing: ease, useNativeDriver: true }),
                Animated.timing(wiggle, { toValue: -1, duration: 700, easing: ease, useNativeDriver: true }),
                Animated.timing(wiggle, { toValue: 0, duration: 350, easing: ease, useNativeDriver: true }),
                Animated.delay(900),
            ])
        );
        loop.start();
        return () => loop.stop();
    }, []);

    const rotate = wiggle.interpolate({ inputRange: [-1, 1], outputRange: ["-14deg", "14deg"] });

    return (
        <Animated.View style={[styles.resultIconCircle, { transform: [{ scale: pop }, { rotate }] }]}>
            <MaterialCommunityIcons name="party-popper" size={scale(28)} color="#E0B820" />
        </Animated.View>
    );
}

async function requestSpin(campaign, token, stationId) {
    const res = await fetch(`${BASE_URL}customer/spin-the-wheel`, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
            campaign_id: campaign.id,
            transaction_id: null,
            station_id: stationId,
        }),
    }).then(processResponse);

    const body = res?.data;

    console.log("Spin Response:", JSON.stringify(body, null, 2));

    if (!body?.success) {
        throw new Error(body?.reason?.message || body?.message || "Request failed");
    }
    return body.data ?? {};
}

function findWinnerIndex(segments, result) {
    const won = result?.reward?.segment ?? result?.segment;
    if (!won) return -1;

    if (won.id != null) {
        const i = segments.findIndex((s) => s.serverId != null && String(s.serverId) === String(won.id));
        if (i >= 0) return i;
    }
    if (won.label) {
        const target = String(won.label).trim().toLowerCase();
        return segments.findIndex((s) => s.label.toLowerCase() === target);
    }
    return -1;
}

export default function SpinTheWheelScreen({ navigation, route }) {
    const { userInfo } = useContext(AuthContext);
    const { refreshPoints } = useContext(PointsDetailContext);
    const campaign = route.params?.campaign ?? null;
    const segments = useMemo(() => normalizeSegments(campaign?.segments), [campaign]);
    const slices = useMemo(() => buildSlices(segments), [segments]);
    const n = slices.length;
    const step = n > 0 ? 360 / n : 0;

    const fontSize = n <= 4 ? 14 : n <= 6 ? 12 : n <= 8 ? 11 : n <= 12 ? 9 : 8;
    const tangential = n <= 6; // few slices: horizontal labels. Many slices: radial labels.
    const chord = n >= 2 ? 2 * TEXT_R * Math.sin(Math.PI / n) : 2 * TEXT_R;
    const maxLabelChars = tangential
        ? Math.max(6, Math.floor((chord * 0.88) / (fontSize * 0.6)))
        : Math.max(5, Math.floor((R - LABEL_INSET - HUB_CLEAR) / (fontSize * 0.6)));

    const [spinning, setSpinning] = useState(false);
    const [hasSpun, setHasSpun] = useState(false);
    const [winner, setWinner] = useState(null);
    const [spinResult, setSpinResult] = useState(null);
    const [station, setStation] = useState(null);
    const [showStationModal, setShowStationModal] = useState(false);
    const [winnerIdx, setWinnerIdx] = useState(-1); // index into `segments`, -1 if unknown
    const [remaining, setRemaining] = useState(campaign?.remaining_claims ?? 0);

    const rotation = useRef(new Animated.Value(0)).current;
    const rotationRef = useRef(0);
    const scrollRef = useRef(null);

    const rotate = rotation.interpolate({
        inputRange: [0, 360],
        outputRange: ["0deg", "360deg"],
    });

    const canSpin = remaining > 0 && n > 0 && !hasSpun;
    const spinsLabel =
        remaining <= 0 ? "No spins left"
            : remaining >= 1000 ? "Unlimited spins"
                : remaining === 1 ? "1 spin left"
                    : `${remaining} spins left`;

    useEffect(() => {
        if (!canSpin) return;
        (async () => {
            try {
                const cached = await AsyncStorage.getItem("stationSelected");
                if (cached) {
                    setStation(JSON.parse(cached));
                    return;
                }
            } catch (e) {
                console.log("Station cache error:", e);
            }
            setShowStationModal(true);
        })();
    }, []);

    useEffect(() => {
        if (!spinning) return;
        const unsubscribe = navigation.addListener("beforeRemove", (e) => e.preventDefault());
        return unsubscribe;
    }, [navigation, spinning]);

    const handleStationConfirm = ({ station: picked }) => {
        setStation(picked);
    };

    // Reward helpers (points never show a coupon code)
    const actualReward = spinResult?.reward?.actualReward;
    const isPointsReward = actualReward?.type === "points";
    const couponCode = !isPointsReward ? spinResult?.coupon?.code : null;

    const handleSpinAgain = () => {
        setHasSpun(false);
        setWinner(null);
        setWinnerIdx(-1);
        setSpinResult(null);
        scrollRef.current?.scrollTo({ y: 0, animated: true });
    };



    const spinTo = (index) =>
        new Promise((resolve) => {
            // Slice i is centred i * step degrees clockwise from 12 o'clock
            const mid = index * step;
            // Land somewhere inside the slice, not always dead centre
            const jitter = (Math.random() - 0.5) * step * 0.6;
            const targetMod = (((360 - mid - jitter) % 360) + 360) % 360;

            const current = rotationRef.current;
            const delta = (((targetMod - (current % 360)) % 360) + 360) % 360;
            const final = current + FULL_SPINS * 360 + delta;
            rotationRef.current = final;

            Animated.timing(rotation, {
                toValue: final,
                duration: SPIN_DURATION,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }).start(() => resolve());
        });

    const handleSpin = async () => {
        if (!canSpin || spinning) return;

        // Step 2: no station yet → open the picker instead of spinning
        if (!station) {
            setShowStationModal(true);
            return;
        }

        setSpinning(true);
        try {
            const result = await requestSpin(campaign, userInfo?.token, station.id);
            const reward = result?.reward;

            // Animation only: land on one of the slices for the matching prize, or any slice if none matches.
            const sourceIndex = findWinnerIndex(segments, result);
            let sliceIndex = Math.floor(Math.random() * n);
            if (sourceIndex >= 0) {
                const candidates = slices.reduce(
                    (acc, sl, i) => (sl.sourceIndex === sourceIndex ? [...acc, i] : acc),
                    []
                );
                sliceIndex = candidates[Math.floor(Math.random() * candidates.length)];
            }
            await spinTo(sliceIndex);
            setWinnerIdx(sourceIndex);

            // What's displayed comes from the backend response.
            setWinner({
                label: reward?.details?.prizeLabel ?? reward?.segment?.label ?? "",
                color: reward?.segment?.color,
            });
            setSpinResult(result);
            setHasSpun(true);
            setRemaining((r) => Math.max(r - 1, 0));
            refreshPoints?.();
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 800);
        } catch (error) {
            console.error("Spin error:", error);
            Alert.alert("Spin failed", error?.message || "Request failed");
        } finally {
            setSpinning(false);
        }
    };

    const handleViewReward = () => navigation.navigate(VIEW_REWARD_ROUTE);

    return (
        <View style={styles.container}>
            <StatusBar barStyle="light-content" />

            <View style={styles.mainContent}>
                <View style={styles.backgroundLayer} pointerEvents="none">
                    <LinearGradient
                        colors={["#FFF6D6", "#FBFAF3", "#F8F9FA"]}
                        locations={[0, 0.35, 1]}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.bgCircleTop} />
                    <View style={styles.bgCircleBottom} />
                </View>

                <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
                    {/* Title */}
                    <View style={styles.headerSection}>
                        <Text style={styles.sectionTitle} numberOfLines={2}>
                            {campaign?.name ?? "Spin the Wheel"}
                        </Text>
                        <View style={styles.titleUnderline} />
                        <Text style={styles.subtitle}>
                            {hasSpun ? "Here's what you got!" : "Tap spin and try your luck ✨"}
                        </Text>
                    </View>

                    {n === 0 ? (
                        <View style={styles.emptyState}>
                            <Ionicons name="alert-circle-outline" size={64} color="#CCC" />
                            <Text style={styles.emptyText}>This wheel isn't ready yet</Text>
                            <Text style={styles.emptySubtext}>No prizes have been set up.</Text>
                        </View>
                    ) : (
                        <>
                            {/* Selected station */}
                            <TouchableOpacity
                                style={styles.stationCard}
                                activeOpacity={0.8}
                                disabled={spinning || hasSpun}
                                onPress={() => setShowStationModal(true)}
                            >
                                <View style={[styles.stationIcon, station && styles.stationIconActive]}>
                                    <Ionicons name="location" size={scale(20)} color={station ? "#E0B820" : "#9CA3AF"} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.stationLabel}>Claim at station</Text>
                                    <Text style={styles.stationName} numberOfLines={1}>
                                        {station ? station.station_name : "Tap to select a station"}
                                    </Text>
                                </View>
                                <Ionicons
                                    name={hasSpun ? "lock-closed" : "chevron-forward"}
                                    size={scale(18)}
                                    color="#9CA3AF"
                                />
                            </TouchableOpacity>
                            {!hasSpun && (
                                <Text style={styles.stationHint}>
                                    {station
                                        ? "Your prize will be claimable at this station."
                                        : "Pick a station before you spin."}
                                </Text>
                            )}

                            {/* Wheel */}
                            <View style={styles.wheelArea}>
                                <View style={styles.wheelOuter}>
                                    {/* Gold rim */}
                                    <LinearGradient
                                        colors={["#F8E08A", "#D4A017", "#F5D45E", "#B8860B"]}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 1 }}
                                        style={styles.rimGradient}
                                    />
                                    <View style={styles.rimInner} />
                                    {BULB_POSITIONS.map((p, i) => (
                                        <View key={i} style={[styles.bulb, { left: p.left, top: p.top }]} />
                                    ))}

                                    {/* Rotating wheel */}
                                    <Animated.View style={{ width: WHEEL_SIZE, height: WHEEL_SIZE, transform: [{ rotate }] }}>
                                        <Svg width={WHEEL_SIZE} height={WHEEL_SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
                                            {slices.map((s, i) => {
                                                const mid = -90 + i * step; // slice 0 is centred on 12 o'clock
                                                const start = mid - step / 2;
                                                const end = mid + step / 2;
                                                const [x1, y1] = polar(start, R);
                                                const [x2, y2] = polar(end, R);
                                                const textColor = textColorFor(s.color);
                                                const lines = wrapLabel(s.label, maxLabelChars);
                                                const lineH = fontSize * 1.15;
                                                const lineOffset = (li) => (li - (lines.length - 1) / 2) * lineH;
                                                const dimmed = hasSpun && winnerIdx >= 0 && s.sourceIndex !== winnerIdx;

                                                const rad = (mid * Math.PI) / 180;
                                                const lower = Math.sin(rad) > 0.01; // lower half: flip so text stays upright
                                                const flip = Math.cos(rad) < 0; // radial labels: left half reads left-to-right
                                                const textY = (lower ? CY + TEXT_R : CY - TEXT_R) + fontSize * 0.35;

                                                return (
                                                    <G key={s.key} opacity={dimmed ? 0.35 : 1}>
                                                        {n === 1 ? (
                                                            <Circle cx={CX} cy={CY} r={R} fill={s.color} stroke="#FFFFFF" strokeWidth="2" />
                                                        ) : (
                                                            <Path
                                                                d={`M ${CX} ${CY} L ${x1} ${y1} A ${R} ${R} 0 ${step > 180 ? 1 : 0} 1 ${x2} ${y2} Z`}
                                                                fill={s.color}
                                                                stroke="#FFFFFF"
                                                                strokeWidth="2"
                                                            />
                                                        )}

                                                        {tangential ? (
                                                            <G rotation={lower ? mid - 90 : mid + 90} origin={`${CX}, ${CY}`}>
                                                                {lines.map((line, li) => (
                                                                    <SvgText
                                                                        key={li}
                                                                        x={CX}
                                                                        y={textY + lineOffset(li)}
                                                                        textAnchor="middle"
                                                                        fontSize={fontSize}
                                                                        fontWeight="700"
                                                                        fill={textColor}
                                                                    >
                                                                        {line}
                                                                    </SvgText>
                                                                ))}
                                                            </G>
                                                        ) : (
                                                            <G rotation={flip ? mid + 180 : mid} origin={`${CX}, ${CY}`}>
                                                                {lines.map((line, li) => (
                                                                    <SvgText
                                                                        key={li}
                                                                        x={flip ? CX - (R - LABEL_INSET) : CX + (R - LABEL_INSET)}
                                                                        y={CY + fontSize * 0.35 + lineOffset(li)}
                                                                        textAnchor={flip ? "start" : "end"}
                                                                        fontSize={fontSize}
                                                                        fontWeight="700"
                                                                        fill={textColor}
                                                                    >
                                                                        {line}
                                                                    </SvgText>
                                                                ))}
                                                            </G>
                                                        )}
                                                    </G>
                                                );
                                            })}
                                        </Svg>
                                    </Animated.View>

                                    {/* Pointer */}
                                    <View style={styles.pointer} pointerEvents="none">
                                        <Svg width={34} height={40} viewBox="0 0 34 40">
                                            <Polygon points="1,1 33,1 17,38" fill="#E02424" stroke="#FFFFFF" strokeWidth="2.5" strokeLinejoin="round" />
                                        </Svg>
                                    </View>

                                    {/* Centre SPIN button */}
                                    <TouchableOpacity
                                        style={[styles.hub, !canSpin && !hasSpun && styles.hubDisabled]}
                                        accessibilityRole="button"
                                        accessibilityLabel="Spin the wheel"
                                        onPress={handleSpin}
                                        disabled={!canSpin || spinning}
                                        activeOpacity={0.85}
                                    >
                                        <LinearGradient colors={["#FFE27A", "#E0B820"]} style={styles.hubInner}>
                                            {spinning ? (
                                                <ActivityIndicator size="small" color="#CC0400" />
                                            ) : hasSpun ? (
                                                <Ionicons name="checkmark" size={scale(32)} color="#CC0400" />
                                            ) : (
                                                <>
                                                    <Svg width={22} height={9} viewBox="0 0 22 9">
                                                        <Path d="M3 8 L1 3 M11 7 L11 1 M19 8 L21 3" stroke="#CC0400" strokeWidth="2" strokeLinecap="round" />
                                                    </Svg>
                                                    <Text style={styles.hubText}>SPIN</Text>
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {hasSpun && winner ? (
                                <>
                                    {/* Result */}
                                    <View style={styles.resultCard}>
                                            <PartyIcon />
                                        <View style={styles.resultRow}>
                                            <View style={styles.resultLine} />
                                            <Text style={styles.resultLabel}>You won</Text>
                                            <View style={styles.resultLine} />
                                        </View>
                                        <Text style={styles.resultPrize} numberOfLines={2}>
                                            {winner.label}
                                        </Text>

                                        {isPointsReward ? (
                                            <View style={styles.pointsInfo}>
                                                <Text style={styles.pointsInfoText}>
                                                    +{actualReward.amount} points added to your account
                                                </Text>
                                                {actualReward.newBalance != null && (
                                                    <Text style={styles.pointsInfoSub}>
                                                        New balance: {Number(actualReward.newBalance).toLocaleString()} pts
                                                    </Text>
                                                )}
                                            </View>
                                        ) : couponCode ? (
                                            <View style={styles.couponBox}>
                                                <Text style={styles.couponLabel}>COUPON CODE</Text>
                                                <Text style={styles.couponCode} selectable>{couponCode}</Text>
                                                {station && (
                                                    <Text style={styles.couponHint} numberOfLines={2}>
                                                        Present this code at {station.station_name}
                                                    </Text>
                                                )}
                                            </View>
                                        ) : null}
                                    </View>

                                    <View style={styles.actionWrap}>
                                        <TouchableOpacity
                                            activeOpacity={0.85}
                                            onPress={isPointsReward ? () => navigation.goBack() : handleViewReward}
                                            style={styles.ctaWrap}
                                        >
                                            <LinearGradient
                                                colors={["#5A4300", "#3A2E00"]}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={styles.cta}
                                            >
                                                <Text style={styles.ctaText}>{isPointsReward ? "Done" : "View Reward"}</Text>
                                                <Ionicons name="chevron-forward" size={scale(20)} color="#FFF" style={styles.ctaChevron} />
                                            </LinearGradient>
                                        </TouchableOpacity>

                                        {remaining > 0 && (
                                            <TouchableOpacity onPress={handleSpinAgain} style={styles.secondaryBtn} activeOpacity={0.7}>
                                                <Text style={styles.secondaryBtnText}>Spin again · {spinsLabel}</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </>
                            ) : (
                                <View style={styles.actionWrap}>
                                    <TouchableOpacity
                                        activeOpacity={0.85}
                                        onPress={handleSpin}
                                        disabled={!canSpin || spinning}
                                        style={[styles.ctaWrap, !canSpin && styles.ctaDisabled]}
                                    >
                                        <LinearGradient
                                            colors={["#5A4300", "#3A2E00"]}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 1 }}
                                            style={styles.cta}
                                        >
                                            {spinning ? (
                                                <>
                                                    <ActivityIndicator size="small" color="#F5D45E" />
                                                    <Text style={[styles.ctaText, { marginLeft: 10 }]}>SPINNING…</Text>
                                                </>
                                            ) : (
                                                <>
                                                    <Text style={styles.ctaText}>{station ? "SPIN NOW" : "SELECT STATION"}</Text>
                                                    <Ionicons name="chevron-forward" size={scale(20)} color="#FFF" style={styles.ctaChevron} />
                                                </>
                                            )}
                                        </LinearGradient>
                                    </TouchableOpacity>

                                    <View style={styles.hintRow}>
                                        <Ionicons name="time-outline" size={scale(16)} color="#666" />
                                        <Text style={styles.hintText}>{spinsLabel}</Text>
                                    </View>

                                    <View style={styles.legend}>
                                        <Text style={styles.legendTitle}>What you can win</Text>
                                        <View style={styles.legendWrap}>
                                            {segments.map((sg) => (
                                                <View key={String(sg.id)} style={styles.legendChip}>
                                                    <View style={[styles.legendDot, { backgroundColor: sg.color }]} />
                                                    <Text style={styles.legendText} numberOfLines={1}>{sg.label}</Text>
                                                </View>
                                            ))}
                                        </View>
                                    </View>
                                </View>
                            )}
                        </>
                    )}
                </ScrollView>
            </View>

            {/* Confetti covers the whole screen, not just the wheel */}
            {hasSpun && (
                <View style={styles.confettiLayer} pointerEvents="none">
                    <ConfettiCannon
                        count={120}
                        origin={{ x: SCREEN_WIDTH / 2, y: -20 }}
                        explosionSpeed={80}
                        fallSpeed={2500}
                        fadeOut
                        autoStart
                    />
                </View>
            )}

            <SpecificStation
                visible={showStationModal}
                onClose={() => setShowStationModal(false)}
                onConfirm={handleStationConfirm}
                isList
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#F8F9FA",
    },
    mainContent: {
        flex: 1,
        marginTop: -30,
        backgroundColor: "#F8F9FA",
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        position: "relative",
        zIndex: 1,
    },
    backgroundLayer: {
        ...StyleSheet.absoluteFillObject,
        borderTopLeftRadius: 30,
        borderTopRightRadius: 30,
        overflow: "hidden",
    },
    bgCircleTop: {
        position: "absolute",
        top: -scale(70),
        right: -scale(60),
        width: scale(220),
        height: scale(220),
        borderRadius: scale(110),
        backgroundColor: "rgba(224,184,32,0.14)",
    },
    bgCircleBottom: {
        position: "absolute",
        bottom: scale(120),
        left: -scale(90),
        width: scale(200),
        height: scale(200),
        borderRadius: scale(100),
        backgroundColor: "rgba(224,184,32,0.08)",
    },
    scrollContent: {
        paddingBottom: 160,
    },
    headerSection: {
        alignItems: "center",
        paddingHorizontal: scale(20),
        paddingTop: scale(24),
        paddingBottom: scale(8),
    },
    sectionTitle: {
        fontSize: scale(24),
        fontWeight: "800",
        color: "#2B1B00",
        letterSpacing: -0.5,
        textAlign: "center",
    },
    titleUnderline: {
        width: scale(60),
        height: 3,
        backgroundColor: "#E0B820",
        borderRadius: 2,
        marginTop: scale(8),
        marginBottom: scale(12),
    },
    subtitle: {
        fontSize: scale(14),
        textAlign: "center",
        color: "#555",
        lineHeight: scale(20),
    },

    // ── Wheel ──
    wheelArea: {
        width: "100%",
        alignItems: "center",
        marginTop: scale(26),
        paddingTop: scale(10),
    },
    wheelOuter: {
        width: OUTER_SIZE,
        height: OUTER_SIZE,
        borderRadius: OUTER_SIZE / 2,
        backgroundColor: "#C9970C",
        alignItems: "center",
        justifyContent: "center",
        shadowColor: "#8A6D00",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.3,
        shadowRadius: 14,
        elevation: 8,
    },
    rimGradient: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: OUTER_SIZE / 2,
    },
    rimInner: {
        position: "absolute",
        width: WHEEL_SIZE + RIM_RING * 2,
        height: WHEEL_SIZE + RIM_RING * 2,
        borderRadius: (WHEEL_SIZE + RIM_RING * 2) / 2,
        borderWidth: RIM_RING,
        borderColor: "#8A6D00",
    },
    bulb: {
        position: "absolute",
        width: BULB_SIZE,
        height: BULB_SIZE,
        borderRadius: BULB_SIZE / 2,
        backgroundColor: "#FFF8D6",
        shadowColor: "#FFFFFF",
        shadowOpacity: 0.9,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 0 },
    },
    pointer: {
        position: "absolute",
        top: -scale(14),
        alignSelf: "center",
        zIndex: 5,
    },
    hub: {
        position: "absolute",
        width: HUB_SIZE,
        height: HUB_SIZE,
        borderRadius: HUB_SIZE / 2,
        shadowColor: "#3A2E00",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.35,
        shadowRadius: 5,
        elevation: 6,
    },
    hubDisabled: {
        opacity: 0.7,
    },
    hubInner: {
        width: "100%",
        height: "100%",
        borderRadius: HUB_SIZE / 2,
        borderWidth: 3,
        borderColor: "#B8860B",
        alignItems: "center",
        justifyContent: "center",
    },
    hubText: {
        fontSize: scale(15),
        fontWeight: "900",
        color: "#CC0400",
        letterSpacing: 0.5,
        marginTop: 1,
    },

    // ── Station ──
    stationCard: {
        flexDirection: "row",
        alignItems: "center",
        gap: scale(12),
        marginHorizontal: scale(20),
        marginTop: scale(18),
        padding: scale(14),
        backgroundColor: "#FFF",
        borderRadius: scale(16),
        borderWidth: 1.5,
        borderColor: "#F6EFD2",
    },
    stationIcon: {
        width: scale(40),
        height: scale(40),
        borderRadius: scale(20),
        backgroundColor: "#F3F4F6",
        alignItems: "center",
        justifyContent: "center",
    },
    stationIconActive: { backgroundColor: "#FFF6D6" },
    stationLabel: {
        fontSize: scale(11),
        fontWeight: "700",
        color: "#9CA3AF",
        textTransform: "uppercase",
        letterSpacing: 0.5,
    },
    stationName: {
        fontSize: scale(15),
        fontWeight: "700",
        color: "#2B1B00",
        marginTop: 2,
    },

    // ── Coupon / points info ──
    couponBox: {
        alignSelf: "stretch",
        alignItems: "center",
        marginTop: scale(12),
        paddingVertical: scale(12),
        paddingHorizontal: scale(12),
        backgroundColor: "#FFF",
        borderRadius: scale(12),
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: "#E0B820",
    },
    couponLabel: {
        fontSize: scale(11),
        fontWeight: "700",
        color: "#8A6D00",
        letterSpacing: 1,
    },
    couponCode: {
        fontSize: scale(26),
        fontWeight: "900",
        color: "#2B1B00",
        letterSpacing: 3,
        marginTop: 4,
    },
    couponHint: {
        fontSize: scale(12),
        color: "#666",
        marginTop: 6,
        textAlign: "center",
    },
    pointsInfo: { alignItems: "center", marginTop: scale(8) },
    pointsInfoText: { fontSize: scale(14), fontWeight: "700", color: "#2B1B00" },
    pointsInfoSub: { fontSize: scale(12), color: "#666", marginTop: 2 },

    // ── Result ──
    resultCard: {
        alignItems: "center",
        marginHorizontal: scale(20),
        marginTop: scale(22),
        paddingVertical: scale(14),
        paddingHorizontal: scale(16),
        backgroundColor: "#FFFDF3",
        borderRadius: scale(16),
        borderWidth: 2,
        borderColor: "#E0B820",
    },
    resultIconCircle: {
        width: scale(52),
        height: scale(52),
        borderRadius: scale(26),
        backgroundColor: "#FFF6D6",
        borderWidth: 1.5,
        borderColor: "rgba(224,184,32,0.35)",
        alignItems: "center",
        justifyContent: "center",
    },
    resultRow: {
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "stretch",
        marginTop: scale(2),
    },
    resultLine: {
        flex: 1,
        height: 1.5,
        backgroundColor: "#E0B820",
        opacity: 0.7,
        marginHorizontal: scale(10),
    },
    resultLabel: {
        fontSize: scale(16),
        fontWeight: "600",
        color: "#2B1B00",
    },
    resultPrize: {
        fontSize: scale(30),
        fontWeight: "800",
        color: "#D0021B",
        marginTop: scale(2),
        textAlign: "center",
    },

    // ── Buttons ──
    actionWrap: {
        paddingHorizontal: scale(20),
        marginTop: scale(20),
    },
    ctaWrap: {
        borderRadius: scale(14),
        shadowColor: "#3A2E00",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 5,
    },
    ctaDisabled: {
        opacity: 0.45,
    },
    cta: {
        height: scale(54),
        borderRadius: scale(14),
        borderWidth: 1.5,
        borderColor: "#E0B820",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
    },
    ctaText: {
        fontSize: scale(18),
        fontWeight: "800",
        color: "#FFFFFF",
        letterSpacing: 0.5,
    },
    ctaChevron: {
        position: "absolute",
        right: scale(18),
    },
    hintRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        marginTop: scale(14),
    },
    hintText: {
        fontSize: scale(14),
        color: "#555",
    },

    confettiLayer: {
        ...StyleSheet.absoluteFillObject,
        zIndex: 20,
        elevation: 20,
    },
    stationHint: {
        marginHorizontal: scale(24),
        marginTop: scale(8),
        fontSize: scale(12),
        color: "#777",
    },
    secondaryBtn: { alignItems: "center", paddingVertical: scale(14) },
    secondaryBtnText: { fontSize: scale(14), fontWeight: "700", color: "#8A6D00" },
    legend: { marginTop: scale(20) },
    legendTitle: {
        fontSize: scale(12),
        fontWeight: "700",
        color: "#9CA3AF",
        textTransform: "uppercase",
        letterSpacing: 0.5,
        marginBottom: scale(8),
    },
    legendWrap: { flexDirection: "row", flexWrap: "wrap", gap: scale(8) },
    legendChip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: "#FFF",
        borderRadius: scale(20),
        borderWidth: 1,
        borderColor: "#F6EFD2",
        paddingHorizontal: scale(10),
        paddingVertical: scale(6),
        maxWidth: "100%",
    },
    legendDot: { width: 10, height: 10, borderRadius: 5 },
    legendText: { fontSize: scale(12), color: "#2B1B00", fontWeight: "600", flexShrink: 1 },

    emptyState: {
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: scale(60),
    },
    emptyText: {
        fontSize: scale(18),
        fontWeight: "600",
        color: "#666",
        marginTop: scale(16),
    },
    emptySubtext: {
        fontSize: scale(14),
        color: "#999",
        marginTop: scale(8),
    },
});