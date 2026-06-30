import React, {useEffect} from 'react';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {StatusBar} from 'react-native';
import {loadStoredChildSession} from '../state/appState';
import HomeScreen from '../screens/HomeScreen';
import OnboardingPermissionsScreen from '../screens/OnboardingPermissionsScreen';
import PairScreen from '../screens/PairScreen';

export type RootStackParamList = {
  Pair: undefined;
  Permissions: undefined;
  Home: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootNavigator = () => {
  useEffect(() => {
    loadStoredChildSession();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor="#F7F8FA" />
      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="Pair"
          screenOptions={{
            headerShown: false,
            contentStyle: {backgroundColor: '#F7F8FA'},
          }}>
          <Stack.Screen name="Pair" component={PairScreen} />
          <Stack.Screen name="Permissions" component={OnboardingPermissionsScreen} />
          <Stack.Screen name="Home" component={HomeScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
};

export default RootNavigator;
