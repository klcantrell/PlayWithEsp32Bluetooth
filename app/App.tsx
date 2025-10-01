import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  Alert,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import { BleManager, Device, State } from 'react-native-ble-plx';
import { Buffer } from 'buffer';

const SERVICE_UUID = '12345678-1234-1234-1234-123456789abc';
const LED_CHAR_UUID = '87654321-4321-4321-4321-cba987654321';

interface BleDevice {
  id: string;
  name: string | null;
}

export default function App() {
  const [bleManager] = useState(() => new BleManager());
  const [devices, setDevices] = useState<BleDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<Device | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [ledState, setLedState] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('Disconnected');

  useEffect(() => {
    const subscription = bleManager.onStateChange((state) => {
      if (state === State.PoweredOn) {
        console.log('Bluetooth is powered on');
      }
    }, true);

    return () => {
      subscription.remove();
      bleManager.destroy();
    };
  }, []);

  const requestBluetoothPermission = async (): Promise<boolean> => {
    if (Platform.OS === 'ios') {
      return true;
    }
    if (Platform.OS === 'android') {
      const apiLevel = parseInt(Platform.Version.toString(), 10);

      if (apiLevel < 31 && PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION) {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      }
      if (PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN && PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT) {
        const result = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
        ]);

        return (
          result['android.permission.BLUETOOTH_CONNECT'] === PermissionsAndroid.RESULTS.GRANTED &&
          result['android.permission.BLUETOOTH_SCAN'] === PermissionsAndroid.RESULTS.GRANTED
        );
      }
    }

    Alert.alert('Permission Error', 'Bluetooth permissions have not been granted');
    return false;
  };

  const scanForDevices = async () => {
    if (isScanning) return;

    try {
      const hasPermission = await requestBluetoothPermission();
      if (!hasPermission) {
        setConnectionStatus('Bluetooth permission denied');
        Alert.alert('Permission Required', 'Bluetooth permission is required to scan for devices');
        return;
      }

      const state = await bleManager.state();
      if (state !== State.PoweredOn) {
        setConnectionStatus('Bluetooth is not enabled');
        Alert.alert('Bluetooth Required', 'Please enable Bluetooth to scan for devices');
        return;
      }

      setDevices([]);
      setIsScanning(true);
      setConnectionStatus('Scanning...');

      bleManager.startDeviceScan(null, null, (error, device) => {
        if (error) {
          console.error('Scan error:', error);
          setIsScanning(false);
          setConnectionStatus('Scan failed');
          return;
        }

        if (device && device.name) {
          setDevices(prevDevices => {
            const exists = prevDevices.find(d => d.id === device.id);
            if (!exists) {
              return [...prevDevices, { id: device.id, name: device.name }];
            }
            return prevDevices;
          });
        }
      });

      setTimeout(() => {
        bleManager.stopDeviceScan();
        setIsScanning(false);
        setConnectionStatus('Scan complete');
      }, 10000);
    } catch (error) {
      console.error('Permission error:', error);
      setConnectionStatus('Permission error');
      setIsScanning(false);
    }
  };

  const connectToDevice = async (deviceId: string) => {
    try {
      setConnectionStatus('Connecting...');

      const device = await bleManager.connectToDevice(deviceId);
      await device.discoverAllServicesAndCharacteristics();

      setConnectedDevice(device);
      setConnectionStatus('Connected');

      device.onDisconnected(() => {
        setConnectedDevice(null);
        setConnectionStatus('Disconnected');
        setLedState(false);
      });

    } catch (error) {
      console.error('Connection error:', error);
      setConnectionStatus('Connection failed');
      Alert.alert('Error', 'Failed to connect to device');
    }
  };

  const disconnectDevice = async () => {
    if (connectedDevice) {
      try {
        await connectedDevice.cancelConnection();
        setConnectedDevice(null);
        setConnectionStatus('Disconnected');
        setLedState(false);
      } catch (error) {
        console.error('Disconnect error:', error);
      }
    }
  };

  const toggleLed = async () => {
    if (!connectedDevice) {
      Alert.alert('Error', 'No device connected');
      return;
    }

    try {
      const newState = !ledState;
      const command = newState ? 'ON' : 'OFF';

      await connectedDevice.writeCharacteristicWithoutResponseForService(
        SERVICE_UUID,
        LED_CHAR_UUID,
        Buffer.from(command).toString('base64')
      );

      setLedState(newState);
    } catch (error) {
      console.error('LED control error:', error);
      Alert.alert('Error', 'Failed to control LED');
    }
  };

  const renderDevice = ({ item }: { item: BleDevice }) => (
    <TouchableOpacity
      style={styles.deviceItem}
      onPress={() => connectToDevice(item.id)}
    >
      <Text style={styles.deviceName}>{item.name}</Text>
      <Text style={styles.deviceId}>{item.id}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>ESP32 BLE LED Control</Text>

      <Text style={styles.status}>Status: {connectionStatus}</Text>

      {!connectedDevice ? (
        <View style={styles.scanSection}>
          <TouchableOpacity
            style={[styles.button, isScanning && styles.buttonDisabled]}
            onPress={scanForDevices}
            disabled={isScanning}
          >
            <Text style={styles.buttonText}>
              {isScanning ? 'Scanning...' : 'Scan for Devices'}
            </Text>
          </TouchableOpacity>

          {devices.length > 0 && (
            <View style={styles.deviceList}>
              <Text style={styles.sectionTitle}>Available Devices:</Text>
              <FlatList
                data={devices}
                renderItem={renderDevice}
                keyExtractor={(item) => item.id}
                style={styles.list}
              />
            </View>
          )}
        </View>
      ) : (
        <View style={styles.controlSection}>
          <Text style={styles.connectedDevice}>
            Connected to: {connectedDevice.name || 'Unknown Device'}
          </Text>

          <TouchableOpacity
            style={[styles.ledButton, ledState ? styles.ledButtonOn : styles.ledButtonOff]}
            onPress={toggleLed}
          >
            <Text style={styles.ledButtonText}>
              LED {ledState ? 'ON' : 'OFF'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.disconnectButton}
            onPress={disconnectDevice}
          >
            <Text style={styles.buttonText}>Disconnect</Text>
          </TouchableOpacity>
        </View>
      )}

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 20,
    color: '#333',
  },
  status: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
    color: '#666',
  },
  scanSection: {
    flex: 1,
  },
  button: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 20,
  },
  buttonDisabled: {
    backgroundColor: '#ccc',
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 10,
    color: '#333',
  },
  deviceList: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  deviceItem: {
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  deviceName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  deviceId: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  controlSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedDevice: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 40,
    color: '#333',
    textAlign: 'center',
  },
  ledButton: {
    width: 150,
    height: 150,
    borderRadius: 75,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  ledButtonOn: {
    backgroundColor: '#4CAF50',
  },
  ledButtonOff: {
    backgroundColor: '#F44336',
  },
  ledButtonText: {
    color: 'white',
    fontSize: 20,
    fontWeight: 'bold',
  },
  disconnectButton: {
    backgroundColor: '#FF6B6B',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    minWidth: 120,
  },
});
