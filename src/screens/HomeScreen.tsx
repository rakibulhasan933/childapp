import React, {useEffect} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {
  connectWebSocket,
  sendStatusUpdate,
} from '../services/wsClient';
import {
  acceptLiveScreenRequest,
  endSession,
  rejectLiveScreenRequest,
} from '../services/liveScreenController';
import {useAppLogs} from '../state/useAppLogs';
import {useAppState} from '../state/appState';
import {shortId} from '../utils/logger';

const HomeScreen = () => {
  const appState = useAppState();
  const logs = useAppLogs();

  useEffect(() => {
    if (appState.childId && appState.childToken && appState.deviceUuid) {
      connectWebSocket(
        appState.childId,
        appState.childToken,
        appState.deviceUuid,
      );
    }
  }, [appState.childId, appState.childToken, appState.deviceUuid]);

  const liveVisible =
    appState.currentState === 'LIVE_SCREEN_ACTIVE' ||
    appState.currentState === 'LIVE_SCREEN_ENDING';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>save-gard child</Text>
            <Text style={styles.title}>Device status</Text>
          </View>
          <StatusChip status={appState.connectionStatus} />
        </View>

        <View style={styles.statusGrid}>
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Presence</Text>
            <Text style={styles.stateText}>{appState.currentState}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Session</Text>
            <Text style={styles.valueText}>
              {shortId(appState.currentSessionId)}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Child info</Text>
          <InfoRow label="Child ID" value={shortId(appState.childId)} />
          <InfoRow label="Device UUID" value={shortId(appState.deviceUuid)} />
        </View>

        {appState.pendingLiveScreenRequest ? (
          <View style={styles.requestPanel}>
            <Text style={styles.requestTitle}>Parent requested live screen</Text>
            <Text style={styles.requestBody}>
              Review this request before sharing the screen.
            </Text>
            <InfoRow
              label="Session"
              value={shortId(appState.pendingLiveScreenRequest.sessionId)}
            />
            <View style={styles.requestActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  rejectLiveScreenRequest(appState.pendingLiveScreenRequest!)
                }
                style={({pressed}) => [
                  styles.rejectButton,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.rejectButtonText}>Reject</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  acceptLiveScreenRequest(appState.pendingLiveScreenRequest!)
                }
                style={({pressed}) => [
                  styles.acceptButton,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.acceptButtonText}>Accept</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {liveVisible ? (
          <View style={styles.liveBanner}>
            <Text style={styles.liveTitle}>Live-screen is active</Text>
            <Text style={styles.liveBody}>
              Screen capture remains active until the session ends or is stopped.
            </Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => sendStatusUpdate()}
            style={({pressed}) => [styles.secondaryButton, pressed && styles.pressed]}>
            <Text style={styles.secondaryButtonText}>Send status</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => endSession('manual stop')}
            disabled={!appState.isScreenSharing}
            style={({pressed}) => [
              appState.isScreenSharing
                ? styles.screenShareButtonOn
                : styles.screenShareButtonOff,
              pressed && styles.pressed,
            ]}>
            <Text
              style={
                appState.isScreenSharing
                  ? styles.screenShareButtonTextOn
                  : styles.screenShareButtonTextOff
              }>
              Screen share: {appState.isScreenSharing ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.logsHeader}>
          <Text style={styles.sectionTitle}>Logs</Text>
          <Text style={styles.logCount}>{logs.length}</Text>
        </View>
        <View style={styles.logsPanel}>
          {logs.length === 0 ? (
            <Text style={styles.emptyLog}>No logs yet.</Text>
          ) : (
            logs.map(log => (
              <View key={log.id} style={styles.logRow}>
                <Text
                  style={[
                    styles.logLevel,
                    log.level === 'error' && styles.logLevelError,
                  ]}>
                  {log.level.toUpperCase()}
                </Text>
                <View style={styles.logContent}>
                  <Text style={styles.logMessage}>{log.message}</Text>
                  <Text style={styles.logTime}>{formatTime(log.timestamp)}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const StatusChip = ({status}: {status: string}) => (
  <View style={[styles.chip, chipStyle(status)]}>
    <Text style={styles.chipText}>{status}</Text>
  </View>
);

const InfoRow = ({label, value}: {label: string; value: string}) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoValue}>{value}</Text>
  </View>
);

const chipStyle = (status: string) => {
  if (status === 'connected') {
    return {backgroundColor: '#DCFCE7', borderColor: '#86EFAC'};
  }
  if (status === 'connecting') {
    return {backgroundColor: '#FEF3C7', borderColor: '#FCD34D'};
  }
  return {backgroundColor: '#FEE2E2', borderColor: '#FCA5A5'};
};

const formatTime = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: '#F7F8FA'},
  container: {padding: 18, paddingBottom: 32},
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  eyebrow: {
    color: '#687385',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0,
    textTransform: 'uppercase',
  },
  title: {color: '#152033', fontSize: 30, fontWeight: '800', marginTop: 4},
  chip: {borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7},
  chipText: {color: '#152033', fontSize: 12, fontWeight: '800'},
  statusGrid: {flexDirection: 'row', gap: 12, marginBottom: 12},
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E7EE',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    padding: 16,
  },
  cardLabel: {color: '#687385', fontSize: 12, fontWeight: '800', marginBottom: 8},
  stateText: {color: '#152033', fontSize: 18, fontWeight: '800'},
  valueText: {color: '#152033', fontSize: 16, fontWeight: '700'},
  infoRow: {
    borderTopColor: '#EDF0F4',
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 12,
    marginTop: 12,
  },
  infoLabel: {color: '#687385', fontSize: 14},
  infoValue: {color: '#152033', fontSize: 14, fontWeight: '800'},
  liveBanner: {
    backgroundColor: '#EAF7EF',
    borderColor: '#9ADEB0',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
    padding: 16,
  },
  liveTitle: {color: '#14532D', fontSize: 16, fontWeight: '800'},
  liveBody: {color: '#286644', fontSize: 14, lineHeight: 20, marginTop: 6},
  requestPanel: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FDBA74',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
    padding: 16,
  },
  requestTitle: {color: '#7C2D12', fontSize: 18, fontWeight: '900'},
  requestBody: {color: '#8A4B1F', fontSize: 14, lineHeight: 20, marginTop: 6},
  requestActions: {flexDirection: 'row', gap: 10, marginTop: 14},
  acceptButton: {
    alignItems: 'center',
    backgroundColor: '#15803D',
    borderRadius: 8,
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
  },
  acceptButtonText: {color: '#FFFFFF', fontSize: 15, fontWeight: '900'},
  rejectButton: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#FDBA74',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
  },
  rejectButtonText: {color: '#9A3412', fontSize: 15, fontWeight: '900'},
  actions: {gap: 10, marginTop: 14},
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#1F6FEB',
    borderRadius: 8,
    minHeight: 50,
    justifyContent: 'center',
  },
  secondaryButtonText: {color: '#FFFFFF', fontSize: 15, fontWeight: '800'},
  screenShareButtonOn: {
    alignItems: 'center',
    backgroundColor: '#EAF7EF',
    borderColor: '#2F9E55',
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 50,
    justifyContent: 'center',
  },
  screenShareButtonOff: {
    alignItems: 'center',
    backgroundColor: '#FFF1F1',
    borderColor: '#FFC9C9',
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 50,
    justifyContent: 'center',
  },
  screenShareButtonTextOn: {color: '#14532D', fontSize: 15, fontWeight: '900'},
  screenShareButtonTextOff: {color: '#A01818', fontSize: 15, fontWeight: '800'},
  pressed: {opacity: 0.72},
  logsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: {color: '#152033', fontSize: 20, fontWeight: '800'},
  logCount: {color: '#687385', fontSize: 13, fontWeight: '800'},
  logsPanel: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E3E7EE',
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyLog: {color: '#687385', padding: 16},
  logRow: {
    borderBottomColor: '#EDF0F4',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  logLevel: {color: '#315C9C', fontSize: 11, fontWeight: '900', width: 42},
  logLevelError: {color: '#A01818'},
  logContent: {flex: 1},
  logMessage: {color: '#26374F', fontSize: 12, lineHeight: 18},
  logTime: {color: '#8B95A1', fontSize: 11, marginTop: 3},
});

export default HomeScreen;
