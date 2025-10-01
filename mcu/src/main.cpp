#include <Arduino.h>
// #include <LiquidCrystal.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

#define SERVICE_UUID "12345678-1234-1234-1234-123456789abc"
#define LED_CHAR_UUID "87654321-4321-4321-4321-cba987654321"

// #define RS 7 // Register Select pin
// #define EN 8 // Enable pin
// #define D4 9 // Data pin 4
// #define D5 10 // Data pin 5
// #define D6 11 // Data pin 6
// #define D7 12 // Data pin 7

// LiquidCrystal lcd(RS, EN, D4, D5, D6, D7);

BLEServer *pServer = NULL;
BLECharacteristic *pLedCharacteristic = NULL;

bool deviceConnected = false;
bool oldDeviceConnected = false;

// Server callbacks
class MyServerCallbacks : public BLEServerCallbacks
{
  void onConnect(BLEServer *pServer)
  {
    deviceConnected = true;
    Serial.println("Client connected");
  };

  void onDisconnect(BLEServer *pServer)
  {
    deviceConnected = false;
    Serial.println("Client disconnected");
  }
};

// LED control characteristic callback
class LedCharacteristicCallbacks : public BLECharacteristicCallbacks
{
  void onWrite(BLECharacteristic *pCharacteristic)
  {
    std::string value = pCharacteristic->getValue();

    if (value.length() > 0)
    {
      Serial.print("LED control received: ");
      Serial.println(value.c_str());

      if (value == "ON" || value == "1")
      {
        digitalWrite(BUILTIN_LED, HIGH);
        Serial.println("LED turned ON");
      }
      else if (value == "OFF" || value == "0")
      {
        digitalWrite(BUILTIN_LED, LOW);
        Serial.println("LED turned OFF");
      }
    }
  }
};

void setup()
{
  Serial.begin(921600);
  pinMode(LED_BUILTIN, OUTPUT);

  BLEDevice::init("ESP32-BLE-Toy");
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());

  BLEService *pService = pServer->createService(SERVICE_UUID);

  pLedCharacteristic = pService->createCharacteristic(
      LED_CHAR_UUID,
      BLECharacteristic::PROPERTY_WRITE);
  pLedCharacteristic->setCallbacks(new LedCharacteristicCallbacks());

  pService->start();

  BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(false);             // No scan response needed
  pAdvertising->setMinPreferred(0x0);               // No connection interval preference
  pAdvertising->setMaxPreferred(0xFFFF);            // No max preference either
  pAdvertising->setAdvertisementType(ADV_TYPE_IND); // General discoverable
  BLEDevice::startAdvertising();

  Serial.println("BLE device ready for connections!");
  Serial.println("Device name: ESP32-BLE-Toy");
  Serial.printf("Service UUID: %s\n", SERVICE_UUID);
}

void loop()
{
  // Handle connection status changes
  if (!deviceConnected && oldDeviceConnected)
  {
    delay(500);                  // Give the bluetooth stack time to process
    pServer->startAdvertising(); // Restart advertising
    Serial.println("Restarting advertising...");
    oldDeviceConnected = deviceConnected;
  }

  if (deviceConnected && !oldDeviceConnected)
  {
    oldDeviceConnected = deviceConnected;
  }

  delay(2000);
}
