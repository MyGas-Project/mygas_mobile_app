import * as React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import WelcomeScreen from "../screens/WelcomeScreen";
import LoginScreen from "../screens/auth/LoginScreen";
import RegisterScreen from "../screens/auth/RegisterScreen";
import BottomNavigation from "./BottomNavigation";
import ScanScreen from "../screens/dashboard/ScanScreen";
import { AuthContext } from "../context/AuthContext";
import { useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Step1 from "../screens/auth/steps/RegisterStep1";
import ProfileScreen from "../screens/dashboard/ProfileScreen";
import NotificationScreen from "../screens/dashboard/NotificationScreen";
import ConnectionLoss from "../screens/ConnectionLoss";
import LoadingPage from "../components/LoadingState";
import { AUTH_URL, BASE_URL, processResponse } from "../config";
import ServerMaintenance from "../screens/ServerBusy";
import PrivacyPolicy from "../screens/PrivacyPolicy";
import TermsCondition from "../screens/TermsCondition";
import CartScreens from "../screens/dashboard/CartScreens";
import RedemptionTransactionScreens from "../screens/dashboard/RedemptionTransactionScreens";
import TransactionDetailsPopup from "../screens/dashboard/components/TransactionDetailsPopup";
import RedemptionScreen from "../screens/dashboard/RedemptionScreen";
import ForgotPasswordScreen from "../screens/auth/ForgotPasswordScreen";
import CardLogin from "../screens/auth/CardLogin";
import OTPverification from "../screens/auth/OTPverification";
import GuestRedemptionScreen from "../screens/guest/GuestRedemptionScreen";
import AgreementScreen from "../screens/AgreementScreen";
import PhoneLogin from "../screens/auth/PhoneLogin";
import NewsDetailScreen from "../screens/dashboard/NewsDetailScreen";
import MyRewardsScreen from "../screens/dashboard/MyRewardsScreen";
import QRCustomer from "../screens/QRCustomer";
import UpdateModal from "./UpdateModal";
import DeviceInfo from "react-native-device-info";
import VersionChecking from "../service/VersionChecking";
import { Platform } from "react-native";

const Stack = createNativeStackNavigator();

export default function Navigation() {
  const { userInfo, userDetails, isLoading } = useContext(AuthContext);
  const [initialRoute, setInitialRoute] = useState(null);
  const [checkingStorage, setCheckingStorage] = useState(true);
  const [checkAgreement, setCheckAgreement] = useState(null);
  const [forceUpdate, setForceUpdate] = useState(false);
  const [storeUrl, setStoreUrl] = useState(null);

  useEffect(() => {
    const checkIfNewUser = async () => {
      try {
        const isNewUser = await AsyncStorage.getItem("newUser");
        const agreementAccepted = await AsyncStorage.getItem('agreementAccepted');

        setCheckAgreement(agreementAccepted);
        setInitialRoute(isNewUser);
      } catch (e) {
        await AsyncStorage.removeItem("newUser");
        setInitialRoute(null);
      } finally {
        setCheckingStorage(false);
      }
    };

    checkIfNewUser();
  }, []);

  useEffect(() => {
    const checkVersion = async () => {
      try {
        const res = await fetch(`${AUTH_URL}app-configuration`);
        const { data, statusCode } = await processResponse(res);

        if (statusCode !== 200) return;

        const config = data?.message?.[Platform.OS];
        if (!config) return;

        const current = DeviceInfo.getVersion();
        const latest = config?.[`${Platform.OS}_app_ver`];
        const url = config?.track_view_url;

        if (!latest || !url) return;
        if (!VersionChecking(latest, current)) return;

        console.log(`Update required: ${latest} > ${current}`);
        setStoreUrl(url);
        // setForceUpdate(true);
      } catch (err) {
        console.log("Version check failed:", err);
      }
    };

    checkVersion();
  }, []);

  // Wait for both AuthContext and storage check to complete
  if (isLoading || checkingStorage) {
    return <LoadingPage />;
  }

  if (forceUpdate) {
    return <UpdateModal
      visible={true}
      onClose={() => { }}
      storeUrl={storeUrl}
    />
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        {userInfo ? (
          <>
            <Stack.Screen
              name="BottomNavigation"
              component={BottomNavigation}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="ScanScreen"
              component={ScanScreen}
              options={{ headerShown: false }}
            />
            {userInfo?.is_guest == 1 ? (
              <Stack.Screen
                name="GuestRedemptionScreen"
                component={GuestRedemptionScreen}
                options={{ headerShown: false }}
              />
            ) : (
              <>
                <Stack.Screen
                  name="CartScreens"
                  component={CartScreens}
                  options={{ headerShown: false }}
                />
                <Stack.Screen
                  name="RedemptionScreen"
                  component={RedemptionScreen}
                  options={{ headerShown: false }}
                />
              </>
            )}
            <Stack.Screen
              name="RedemptionTransactionScreens"
              component={RedemptionTransactionScreens}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="TransactionDetailsPopup"
              component={TransactionDetailsPopup}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="NewsDetailScreen"
              component={NewsDetailScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="MyRewards"
              component={MyRewardsScreen}
              options={{ headerShown: false }}
            />
          </>
        ) : (
          <>
            {!initialRoute && checkAgreement !== 'true' && (
              <>
                <Stack.Screen
                  name="Welcome"
                  component={WelcomeScreen}
                  options={{ headerShown: false }}
                />
                <Stack.Screen
                  name="AgreementScreen"
                  component={AgreementScreen}
                  options={{ headerShown: false }}
                />
              </>
            )}
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="CardLogin"
              component={CardLogin}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="PhoneLogin"
              component={PhoneLogin}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="OTPverification"
              component={OTPverification}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="ForgotPassword"
              component={ForgotPasswordScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Register"
              component={RegisterScreen}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="Step1"
              component={Step1}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="QRCustomer"
              component={QRCustomer}
              options={{ headerShown: false }}
            />
          </>
        )}
        <Stack.Screen
          name="ConnectionLoss"
          component={ConnectionLoss}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ServerMaintenance"
          component={ServerMaintenance}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="TermsCondition"
          component={TermsCondition}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="PrivacyPolicy"
          component={PrivacyPolicy}
          options={{ headerShown: false }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}