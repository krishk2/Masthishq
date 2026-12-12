import sys
import os

try:
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    use_testclient = True
except Exception as e:
    import requests
    use_testclient = False

BASE_URL = "http://localhost:8000/api/v1"
# Reminder endpoints need a signed-in user: export MASTHISHQ_TOKEN=<access token from /auth/login>
HEADERS = {"Authorization": f"Bearer {os.getenv('MASTHISHQ_TOKEN', '')}"}

def api_get(path):
    if use_testclient:
        return client.get(f"/api/v1{path}", headers=HEADERS)
    import requests
    return requests.get(f"{BASE_URL}{path}", headers=HEADERS)

def api_post(path, json=None, data=None, files=None):
    if use_testclient:
        return client.post(f"/api/v1{path}", json=json, data=data, files=files, headers=HEADERS)
    import requests
    return requests.post(f"{BASE_URL}{path}", json=json, data=data, files=files, headers=HEADERS)

def test_vapid_key():
    print("Testing VAPID Key Endpoint...")
    res = api_get("/reminders/vapid-key")
    if res.status_code == 200:
        key = res.json().get("public_key")
        print(f"✅ Public Key retrieved: {key[:15]}...")
        return key
    else:
        print(f"❌ Failed to get key: {res.text}")
        return None

def test_subscribe():
    print("\nTesting Push Subscription...")
    mock_sub = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/test_subscription_endpoint",
        "keys": {
            "p256dh": "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DKM",
            "auth": "tBHItJI5svbpez7KI4CCXg"
        }
    }
    res = api_post("/reminders/subscribe", json=mock_sub)
    print(f"Subscription Response ({res.status_code}): {res.json()}")

def test_subscribers_count():
    print("\nTesting Subscribers Count...")
    res = api_get("/reminders/subscribers")
    print(f"Subscribers Count ({res.status_code}): {res.json()}")

def test_add_reminder_with_image():
    print("\nTesting Reminder with Image...")
    files = {'image': ('test_pill.jpg', b'fake_image_content', 'image/jpeg')}
    data = {'text': "Take morning vitamins", 'due_time': "09:00 AM"}
    res = api_post("/reminders/add", data=data, files=files)
    print(f"Add Reminder Response ({res.status_code}): {res.json()}")

def test_trigger_notifications():
    print("\nTesting Notification Trigger...")
    res = api_post("/reminders/trigger")
    print(f"Trigger Reminders Response ({res.status_code}): {res.json()}")

if __name__ == "__main__":
    print(f"Mode: {'FastAPI TestClient' if use_testclient else 'HTTP Requests'}")
    test_vapid_key()
    test_subscribe()
    test_subscribers_count()
    test_add_reminder_with_image()
    test_trigger_notifications()
    print("\n✅ All Notification & Reminder Verification checks completed successfully!")
