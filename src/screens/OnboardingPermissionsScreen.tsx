import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useState} from 'react';
import {
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {logError, logInfo} from '../utils/logger';

type Props = NativeStackScreenProps<RootStackParamList, 'Permissions'>;

const OnboardingPermissionsScreen = ({navigation}: Props) => {
  const [loading, setLoading] = useState(false);

  const onContinue = async () => {
    setLoading(true);
    try {
      if (Platform.OS === 'android' && Platform.Version >= 33) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        logInfo('PERM', `POST_NOTIFICATIONS=${result}`);
      } else {
        logInfo('PERM', 'POST_NOTIFICATIONS=not_required');
      }
      navigation.replace('Home');
    } catch (error) {
      logError(
        'PERM',
        `permission request failed ${error instanceof Error ? error.message : String(error)}`,
      );
      navigation.replace('Home');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View>
          <Text style={styles.title}>Permissions & Privacy</Text>
          <Text style={styles.body}>
            Internet access connects this child app to the save-gard server.
            Screen capture is requested only when an admin starts live-screen.
          </Text>
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Live-screen consent</Text>
          <Text style={styles.noticeBody}>
            Android will show a system prompt before capture starts. Denying it
            rejects that live-screen session.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={loading}
          onPress={onContinue}
          style={({pressed}) => [
            styles.button,
            (pressed || loading) && styles.buttonPressed,
          ]}>
          <Text style={styles.buttonText}>{loading ? 'Checking...' : 'Continue'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: '#F7F8FA'},
  container: {flex: 1, justifyContent: 'space-between', padding: 24},
  title: {color: '#152033', fontSize: 32, fontWeight: '800', marginTop: 24},
  body: {color: '#566170', fontSize: 16, lineHeight: 24, marginTop: 14},
  notice: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E7EE',
    borderRadius: 8,
    borderWidth: 1,
    padding: 18,
  },
  noticeTitle: {color: '#152033', fontSize: 16, fontWeight: '800'},
  noticeBody: {color: '#566170', fontSize: 15, lineHeight: 22, marginTop: 8},
  button: {
    alignItems: 'center',
    backgroundColor: '#1F6FEB',
    borderRadius: 8,
    minHeight: 54,
    justifyContent: 'center',
  },
  buttonPressed: {opacity: 0.72},
  buttonText: {color: '#FFFFFF', fontSize: 16, fontWeight: '800'},
});

export default OnboardingPermissionsScreen;
