#!/usr/bin/env python3
"""
EMQX Cloud 連接測試腳本
用於測試設備連接到 EMQX Cloud 並發送數據到 PUYOUNG 系統
"""

import paho.mqtt.client as mqtt
import json
import time
import ssl
import sys

# ========== 配置區域 ==========
# 請修改以下參數

# EMQX Cloud 連接資訊（從控制台複製）
BROKER = "your-deployment.emqxsl.com"  # 例如: xxxxx.emqxsl.com
PORT = 8883  # TLS 加密端口

# EMQX Cloud 認證憑證
USERNAME = "your_username"  # EMQX Cloud 中設定的用戶名
PASSWORD = "your_password"  # EMQX Cloud 中設定的密碼

# 設備資訊
DEVICE_SN = "12345"  # 必須與 PUYOUNG 系統中的設備 SN 一致
CLIENT_ID = f"device_sn_{DEVICE_SN}"

# 測試參數
SEND_INTERVAL = 10  # 發送間隔（秒）
TEST_COUNT = 5  # 測試發送次數

# ==============================

# 全局變數
connected = False
message_count = 0

def on_connect(client, userdata, flags, rc):
    """連接回調"""
    global connected
    if rc == 0:
        print("✅ 成功連接到 EMQX Cloud!")
        print(f"   Broker: {BROKER}")
        print(f"   Client ID: {CLIENT_ID}")
        print(f"   Username: {USERNAME}")
        print()
        connected = True
    else:
        print(f"❌ 連接失敗！")
        print(f"   錯誤碼: {rc}")
        print()
        print("錯誤碼說明:")
        error_codes = {
            1: "不正確的協議版本",
            2: "無效的 Client ID",
            3: "伺服器不可用",
            4: "錯誤的用戶名或密碼",
            5: "未授權",
        }
        if rc in error_codes:
            print(f"   {error_codes[rc]}")
        print()
        print("📋 檢查清單:")
        print("   1. Broker 地址是否正確？")
        print("   2. Username 和 Password 是否正確？")
        print("   3. 認證憑證是否已在 EMQX Cloud 中創建？")
        print("   4. 網路連接是否正常？")
        connected = False

def on_disconnect(client, userdata, rc):
    """斷線回調"""
    global connected
    connected = False
    if rc != 0:
        print(f"⚠️  意外斷線！錯誤碼: {rc}")
        print("   嘗試重新連接...")
    else:
        print("📴 正常斷線")

def on_publish(client, userdata, mid):
    """發布回調"""
    global message_count
    message_count += 1
    print(f"   ✓ 消息已發送到 EMQX Cloud (mid: {mid})")

def on_log(client, userdata, level, buf):
    """日誌回調（調試用）"""
    # print(f"[LOG] {buf}")
    pass

def create_test_data(index):
    """生成測試數據"""
    # 模擬溫濕度感測器數據
    temperature = round(20 + index * 1.5, 1)
    humidity = round(50 + index * 3, 1)
    
    return {
        "temperature": temperature,
        "humidity": humidity,
        "index": index
    }

def validate_config():
    """驗證配置"""
    print("🔍 檢查配置...")
    print()
    
    errors = []
    
    if BROKER == "your-deployment.emqxsl.com":
        errors.append("❌ 請設定正確的 BROKER 地址")
    else:
        print(f"✓ Broker: {BROKER}")
    
    if USERNAME == "your_username":
        errors.append("❌ 請設定正確的 USERNAME")
    else:
        print(f"✓ Username: {USERNAME}")
    
    if PASSWORD == "your_password":
        errors.append("❌ 請設定正確的 PASSWORD")
    else:
        print(f"✓ Password: {'*' * len(PASSWORD)}")
    
    if DEVICE_SN == "12345":
        print(f"⚠️  使用預設設備 SN: {DEVICE_SN}")
        print(f"   請確保 PUYOUNG 系統中已創建此設備")
    else:
        print(f"✓ Device SN: {DEVICE_SN}")
    
    print()
    
    if errors:
        print("配置錯誤:")
        for error in errors:
            print(f"  {error}")
        print()
        print("請修改腳本頂部的配置區域，然後重新運行")
        return False
    
    return True

def test_connection():
    """測試連接"""
    print("=" * 70)
    print("🚀 EMQX Cloud 連接測試")
    print("=" * 70)
    print()
    
    # 驗證配置
    if not validate_config():
        return False
    
    print("-" * 70)
    print()
    
    # 創建 MQTT 客戶端
    print("📦 創建 MQTT 客戶端...")
    client = mqtt.Client(CLIENT_ID, protocol=mqtt.MQTTv311)
    
    # 設定回調
    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_publish = on_publish
    client.on_log = on_log
    
    # 設定認證
    client.username_pw_set(USERNAME, PASSWORD)
    
    # 設定 TLS/SSL
    print("🔐 設定 TLS/SSL 加密...")
    try:
        client.tls_set(
            cert_reqs=ssl.CERT_REQUIRED,
            tls_version=ssl.PROTOCOL_TLS
        )
        print("   ✓ TLS 已啟用")
    except Exception as e:
        print(f"   ❌ TLS 設定失敗: {e}")
        return False
    
    print()
    
    # 連接到 EMQX Cloud
    print(f"🔌 正在連接到 {BROKER}:{PORT}...")
    try:
        client.connect(BROKER, PORT, 60)
        client.loop_start()
    except Exception as e:
        print(f"❌ 連接異常: {e}")
        print()
        print("可能的原因:")
        print("  1. Broker 地址錯誤")
        print("  2. 網路連接問題")
        print("  3. 防火牆阻擋")
        return False
    
    # 等待連接
    wait_time = 0
    while not connected and wait_time < 10:
        time.sleep(0.5)
        wait_time += 0.5
    
    if not connected:
        print("❌ 連接超時")
        client.loop_stop()
        client.disconnect()
        return False
    
    print("-" * 70)
    print()
    
    # 發送測試數據
    print(f"📊 開始發送測試數據 (共 {TEST_COUNT} 次，間隔 {SEND_INTERVAL} 秒)")
    print()
    
    topic = f"devices/{DEVICE_SN}/data"
    success_count = 0
    
    for i in range(TEST_COUNT):
        if not connected:
            print("⚠️  連接已斷開，停止發送")
            break
        
        # 生成測試數據
        data = create_test_data(i + 1)
        payload = json.dumps(data)
        
        print(f"📤 第 {i+1}/{TEST_COUNT} 次發送:")
        print(f"   Topic: {topic}")
        print(f"   Payload: {payload}")
        
        # 發布消息
        try:
            result = client.publish(topic, payload, qos=1)
            if result.rc == mqtt.MQTT_ERR_SUCCESS:
                success_count += 1
                # 等待發布回調
                time.sleep(0.5)
            else:
                print(f"   ❌ 發送失敗，錯誤碼: {result.rc}")
        except Exception as e:
            print(f"   ❌ 發送異常: {e}")
        
        print()
        
        # 等待下次發送（最後一次不等待）
        if i < TEST_COUNT - 1:
            print(f"⏳ 等待 {SEND_INTERVAL} 秒...")
            print()
            time.sleep(SEND_INTERVAL)
    
    # 停止循環
    print("-" * 70)
    print()
    print("🛑 停止連接...")
    client.loop_stop()
    client.disconnect()
    
    # 統計
    print()
    print("=" * 70)
    print("📈 測試統計")
    print("=" * 70)
    print(f"總發送次數: {TEST_COUNT}")
    print(f"成功次數: {success_count}")
    print(f"失敗次數: {TEST_COUNT - success_count}")
    print(f"成功率: {success_count / TEST_COUNT * 100:.1f}%")
    print()
    
    if success_count == TEST_COUNT:
        print("✅ 全部發送成功！")
        print()
        print("📋 下一步：")
        print("1. 前往 Supabase Dashboard")
        print("2. 進入 Edge Functions → Logs")
        print("3. 搜尋 '[MQTT Webhook]' 確認數據已接收")
        print()
        print("4. 登入 PUYOUNG 系統")
        print("5. 進入「項目監控」頁面")
        print(f"6. 查看設備 '{DEVICE_SN}' 的狀態")
        print("7. 確認數據已更新且設備狀態為 ONLINE")
    elif success_count > 0:
        print("⚠️  部分發送成功")
        print()
        print("可能原因:")
        print("  - 網路不穩定")
        print("  - EMQX Cloud 服務波動")
    else:
        print("❌ 全部發送失敗")
        print()
        print("檢查項目:")
        print("  1. 連接是否成功？")
        print("  2. Topic 格式是否正確？")
        print("  3. Payload 格式是否正確？")
    
    print()
    print("=" * 70)
    
    return success_count > 0

def interactive_mode():
    """互動模式"""
    print()
    print("🎯 互動式測試模式")
    print()
    
    while True:
        print()
        print("請選擇操作:")
        print("1. 運行標準測試")
        print("2. 發送單次測試數據")
        print("3. 自定義測試參數")
        print("4. 查看當前配置")
        print("5. 退出")
        print()
        
        choice = input("請輸入選項 (1-5): ").strip()
        
        if choice == "1":
            print()
            test_connection()
        elif choice == "2":
            print()
            print("發送單次測試數據...")
            # TODO: 實現單次發送
            print("功能開發中")
        elif choice == "3":
            print()
            print("自定義測試參數...")
            # TODO: 實現自定義參數
            print("功能開發中")
        elif choice == "4":
            print()
            print("=" * 70)
            print("當前配置")
            print("=" * 70)
            print(f"Broker: {BROKER}")
            print(f"Port: {PORT}")
            print(f"Username: {USERNAME}")
            print(f"Password: {'*' * len(PASSWORD)}")
            print(f"Device SN: {DEVICE_SN}")
            print(f"Client ID: {CLIENT_ID}")
            print(f"發送間隔: {SEND_INTERVAL} 秒")
            print(f"測試次數: {TEST_COUNT}")
            print("=" * 70)
        elif choice == "5":
            print()
            print("👋 再見！")
            break
        else:
            print("❌ 無效選項，請重新輸入")

if __name__ == "__main__":
    # 檢查依賴
    try:
        import paho.mqtt.client as mqtt
    except ImportError:
        print("❌ 缺少依賴套件！")
        print()
        print("請執行以下命令安裝:")
        print("  pip install paho-mqtt")
        print()
        sys.exit(1)
    
    # 解析命令列參數
    if len(sys.argv) > 1:
        if sys.argv[1] == "--help" or sys.argv[1] == "-h":
            print("EMQX Cloud 測試腳本")
            print()
            print("使用方法:")
            print("  python test_emqx_cloud.py          # 運行標準測試")
            print("  python test_emqx_cloud.py -i       # 互動模式")
            print("  python test_emqx_cloud.py --help   # 顯示幫助")
            print()
        elif sys.argv[1] == "-i" or sys.argv[1] == "--interactive":
            interactive_mode()
        else:
            print(f"❌ 未知參數: {sys.argv[1]}")
            print("使用 --help 查看使用說明")
            sys.exit(1)
    else:
        # 運行標準測試
        success = test_connection()
        sys.exit(0 if success else 1)
