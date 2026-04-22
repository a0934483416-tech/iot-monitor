#!/usr/bin/env python3
"""
EMQX Webhook 測試腳本
用於測試 PUYOUNG 系統的 MQTT Webhook 端點
"""

import requests
import json
import sys

# ========== 配置區域 ==========
# 請修改以下參數

SUPABASE_PROJECT_ID = "your-project-id"  # 替換為您的 Supabase Project ID
USERNAME = "your_username"  # 替換為您的 PUYOUNG 用戶名
DEVICE_SN = "12345"  # 替換為您要測試的設備 SN

# ==============================

WEBHOOK_URL = f"https://{SUPABASE_PROJECT_ID}.supabase.co/functions/v1/make-server-58cb0914/mqtt/webhook"

def test_webhook(temperature=25.5, humidity=60):
    """
    測試 MQTT Webhook 端點
    
    Args:
        temperature: 溫度值（預設 25.5）
        humidity: 濕度值（預設 60）
    """
    print("=" * 60)
    print("🔬 PUYOUNG MQTT Webhook 測試工具")
    print("=" * 60)
    print()
    
    # 構建測試數據
    payload = {
        "clientid": f"device_sn_{DEVICE_SN}",
        "username": USERNAME,
        "topic": f"devices/{DEVICE_SN}/data",
        "payload": json.dumps({
            "temperature": temperature,
            "humidity": humidity
        }),
        "qos": 1,
        "timestamp": 1647856123456
    }
    
    print("📤 發送測試數據...")
    print()
    print("Webhook URL:")
    print(f"  {WEBHOOK_URL}")
    print()
    print("請求內容:")
    print(json.dumps(payload, indent=2, ensure_ascii=False))
    print()
    print("-" * 60)
    
    try:
        # 發送 POST 請求
        response = requests.post(
            WEBHOOK_URL,
            headers={"Content-Type": "application/json"},
            json=payload,
            timeout=10
        )
        
        print()
        print(f"📥 收到回應 (HTTP {response.status_code})")
        print()
        
        # 解析回應
        try:
            response_data = response.json()
            print("回應內容:")
            print(json.dumps(response_data, indent=2, ensure_ascii=False))
        except:
            print("回應內容 (非 JSON):")
            print(response.text)
        
        print()
        print("-" * 60)
        print()
        
        # 判斷結果
        if response.status_code == 200:
            print("✅ 測試成功！")
            print()
            print("📋 下一步：")
            print("1. 登入 PUYOUNG 系統")
            print("2. 進入「項目監控」頁面")
            print(f"3. 查看設備 {DEVICE_SN} 的最新數據")
            print("4. 確認數據已更新且設備狀態為 ONLINE")
        elif response.status_code == 404:
            print("❌ 測試失敗：設備不存在")
            print()
            print("📋 解決方案：")
            print("1. 登入 PUYOUNG 系統")
            print("2. 進入「設備管理」頁面")
            print(f"3. 新增設備，SN 設定為：{DEVICE_SN}")
            print(f"4. 確認用戶名為：{USERNAME}")
        elif response.status_code == 400:
            print("❌ 測試失敗：請求參數錯誤")
            print()
            print("請檢查上方的錯誤訊息")
        else:
            print(f"❌ 測試失敗：HTTP {response.status_code}")
            
    except requests.exceptions.ConnectionError:
        print()
        print("❌ 連接失敗！")
        print()
        print("可能原因：")
        print("1. Supabase Project ID 錯誤")
        print("2. 網路連接問題")
        print("3. Webhook URL 不正確")
        print()
        print(f"當前 URL: {WEBHOOK_URL}")
        
    except requests.exceptions.Timeout:
        print()
        print("❌ 請求超時！")
        print()
        print("可能原因：")
        print("1. Supabase Edge Function 啟動中")
        print("2. 網路延遲過高")
        print("3. 後端處理時間過長")
        
    except Exception as e:
        print()
        print(f"❌ 發生錯誤：{str(e)}")
    
    print()
    print("=" * 60)


def interactive_test():
    """互動式測試模式"""
    print()
    print("🎯 互動式測試模式")
    print()
    
    # 檢查配置
    if SUPABASE_PROJECT_ID == "your-project-id":
        print("⚠️  請先修改腳本中的配置：")
        print("   - SUPABASE_PROJECT_ID")
        print("   - USERNAME")
        print("   - DEVICE_SN")
        print()
        return
    
    while True:
        print()
        print("請選擇測試模式：")
        print("1. 預設值測試 (溫度: 25.5°C, 濕度: 60%)")
        print("2. 自定義數值測試")
        print("3. 退出")
        print()
        
        choice = input("請輸入選項 (1-3): ").strip()
        
        if choice == "1":
            test_webhook()
        elif choice == "2":
            try:
                temp = float(input("請輸入溫度值: ").strip())
                hum = float(input("請輸入濕度值: ").strip())
                test_webhook(temp, hum)
            except ValueError:
                print("❌ 輸入格式錯誤，請輸入數字！")
        elif choice == "3":
            print("👋 再見！")
            break
        else:
            print("❌ 無效選項，請重新輸入")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        # 命令列模式
        if sys.argv[1] == "--help" or sys.argv[1] == "-h":
            print("使用方法：")
            print("  python test_mqtt_webhook.py              # 互動式模式")
            print("  python test_mqtt_webhook.py <temp> <hum> # 直接測試")
            print()
            print("範例：")
            print("  python test_mqtt_webhook.py 28.5 65")
        elif len(sys.argv) == 3:
            try:
                temp = float(sys.argv[1])
                hum = float(sys.argv[2])
                test_webhook(temp, hum)
            except ValueError:
                print("❌ 參數格式錯誤，請輸入數字")
                sys.exit(1)
        else:
            print("❌ 參數數量錯誤")
            print("使用 --help 查看使用說明")
            sys.exit(1)
    else:
        # 互動式模式
        interactive_test()
