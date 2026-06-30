import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {RootStackParamList} from '../navigation/RootNavigator';
import {pairDevice} from '../services/apiClient';
import {saveChildSession, useAppState} from '../state/appState';
import {useAppLogs} from '../state/useAppLogs';
import {logError, logInfo, shortId} from '../utils/logger';

type Props = NativeStackScreenProps<RootStackParamList, 'Pair'>;

const PairScreen = ({navigation}: Props) => {
  const appState = useAppState();
  const logs = useAppLogs();
  const [pairingCode, setPairingCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (appState.hydrated && appState.childToken && appState.deviceUuid) {
      navigation.replace('Home');
    }
  }, [appState.childToken, appState.deviceUuid, appState.hydrated, navigation]);

  const onPair = async () => {
    const code = pairingCode.trim();
    if (!code) {
      setError('Enter the pairing code shown in the parent dashboard.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Backend endpoint: POST /api/child/pair creates/links this child device and returns a child JWT.
      const response = await pairDevice(code, appState.deviceUuid ?? undefined);
      await saveChildSession(
        response.childId,
        response.childToken,
        response.deviceUuid,
      );
      logInfo(
        'PAIR',
        `success childId=${shortId(response.childId)} deviceUuid=${shortId(response.deviceUuid)}`,
      );
      // On success the saved token is used by the WebSocket connection from Home.
      navigation.replace('Permissions');
    } catch (pairError) {
      // On failure keep the user on this screen and show a friendly retry message.
      const reason =
        pairError instanceof Error ? pairError.message : 'Unable to pair device';
      logError('PAIR', `failed reason=${reason}`);
      setError('Pairing failed. Check the code and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>save-gard child</Text>
          <Text style={styles.title}>Pair device</Text>
          <Text style={styles.subtitle}>
            Link this Android device to an approved parent account.
          </Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.label}>Pairing code</Text>
          <TextInput
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!loading}
            onChangeText={setPairingCode}
            placeholder="Enter pairing code"
            placeholderTextColor="#8B95A1"
            style={styles.input}
            value={pairingCode}
          />
          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={loading}
            onPress={onPair}
            style={({pressed}) => [
              styles.button,
              (pressed || loading) && styles.buttonPressed,
            ]}>
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>PAIR</Text>
            )}
          </Pressable>
        </View>

        {logs[0] ? (
          <View style={styles.logPreview}>
            <Text style={styles.logLabel}>Latest log</Text>
            <Text style={styles.logText} numberOfLines={2}>
              {logs[0].message}
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: '#F7F8FA'},
  container: {flex: 1, padding: 24, justifyContent: 'center'},
  header: {marginBottom: 24},
  eyebrow: {
    color: '#687385',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0,
    textTransform: 'uppercase',
  },
  title: {color: '#152033', fontSize: 34, fontWeight: '800', marginTop: 8},
  subtitle: {color: '#5B6472', fontSize: 16, lineHeight: 23, marginTop: 8},
  panel: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E7EE',
    borderRadius: 8,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#152033',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 2,
  },
  label: {color: '#333D4D', fontSize: 13, fontWeight: '700', marginBottom: 8},
  input: {
    borderColor: '#C8D0DC',
    borderRadius: 8,
    borderWidth: 1,
    color: '#152033',
    fontSize: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  errorCard: {
    backgroundColor: '#FFF1F1',
    borderColor: '#FFC9C9',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
    padding: 12,
  },
  errorText: {color: '#A01818', fontSize: 14, lineHeight: 20},
  button: {
    alignItems: 'center',
    backgroundColor: '#1F6FEB',
    borderRadius: 8,
    marginTop: 16,
    minHeight: 52,
    justifyContent: 'center',
  },
  buttonPressed: {opacity: 0.72},
  buttonText: {color: '#FFFFFF', fontSize: 15, fontWeight: '800'},
  logPreview: {
    backgroundColor: '#EDF4FF',
    borderColor: '#CFE0FF',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 18,
    padding: 12,
  },
  logLabel: {color: '#315C9C', fontSize: 12, fontWeight: '800'},
  logText: {color: '#26374F', fontSize: 13, lineHeight: 19, marginTop: 4},
});

export default PairScreen;
