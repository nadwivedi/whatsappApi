# API Message Sender - Developer Integration Guide

Welcome to the API Integration Guide! This document explains how you (the third-party frontend/admin) can connect to our core WhatsApp engine using your designated API Key.

## Base URL
All requests must be made to:
`http://<SERVER_IP>:5005/api/v1`

## Authentication
Every request to the API requires your unique API Key. You must include it in the headers of your HTTP request.

**Header Name:** `x-api-key`
**Value:** `YOUR_UNIQUE_API_KEY`

---

# Manage Sessions
This section explains how to link phones, relogin if a session expires, and delete old sessions.

## 1. Requesting the Login QR Code (Add Session)
You can link **multiple phones** to your single API Key to increase sending bandwidth! Every time you hit this endpoint, a new unique session is created, and a Base64 QR Code string is immediately returned for you to scan.

**Endpoint:** `POST /sessions/add`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/sessions/add", {
  method: "POST",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
.then(res => res.json())
.then(data => {
    // data.qr contains the base64 image string!
    if (data.qr) {
        document.getElementById('qr-image').src = data.qr;
    }
});
```

**Response:**
```json
{
  "success": true,
  "sessionId": "sess_f47ac1",
  "qr": "data:image/png;base64,iVBORw0KGgoAAA...",
  "message": "Please scan this QR code to connect the session."
}
```

## 2. Reconnect (Relogin) an Existing Session
If a session gets disconnected or the login expires, you can call this endpoint to get a new QR code for the **same** Session ID. This is useful if you store Session IDs in your database and want to keep them consistent.

**Endpoint:** `POST /sessions/:sessionId/reconnect`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/sessions/sess_f47ac1/reconnect", {
  method: "POST",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
```

**Response:**
```json
{
  "success": true,
  "sessionId": "sess_f47ac1",
  "qr": "data:image/png;base64,...",
  "message": "Scan this QR to reconnect."
}
```

## 3. Delete Session
Completely logout and remove a session from our server and your API key. This will also clear the browser RAM associated with this session.

**Endpoint:** `DELETE /sessions/:sessionId`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/sessions/sess_f47ac1", {
  method: "DELETE",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
```

**Response:**
```json
{
  "success": true,
  "message": "Session deleted successfully"
}
```

---

## 4. Checking Linked Phones (Sessions)
Check how many active phones are currently connected to your API key and track their message limits.

**Endpoint:** `GET /sessions`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/sessions", {
  method: "GET",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
```

**Response:**
```json
{
  "organization": "My Company",
  "totalSessions": 1,
  "connectedSessions": 1,
  "sessions": [
    {
      "sessionId": "sess_abc123",
      "connected": true,
      "number": "919000000000@c.us",
      "hourlyLimit": 50,
      "dailyLimit": 500,
      "sentThisHour": 2,
      "sentToday": 15,
      "hourlyResetAt": "2026-05-05T11:15:00.000Z",
      "dailyResetAt": "2026-05-06T10:15:00.000Z"
    }
  ]
}
```

## 5. Check Single Session Status
Check if a specific session is currently online or offline. This is useful for polling status while a QR code is open.

**Endpoint:** `GET /sessions/:sessionId/status`

**Response:**
```json
{
  "sessionId": "sess_abc123",
  "connected": true,
  "number": "919000000000@c.us"
}
```

---

## 6. Rolling Rate Limits
To protect against WhatsApp bans, each session has its own rolling message limit.

- **Hourly Limit**: Resets exactly 1 hour after the first message in the current window was sent.
- **Daily Limit**: Resets exactly 24 hours after the first message in the current window was sent.
- **Auto-Wait**: If all your sessions hit their limits, the message queue will automatically pause and retry once a window opens up.

---

## 7. Sending Automated Messages

Once your session is active, you can push messages to our queue engine. 

**Automatic Round-Robin Load Balancing:** Our backend automatically cycles through all your **connected** sessions that have **remaining limit**. If you have 3 phones, Message 1 goes to Phone A, Message 2 to Phone B, etc.

**Endpoint:** `POST /messages/send`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/messages/send", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": "your-api-key-here"
  },
  body: JSON.stringify({
    "messages": [
      { 
        "number": "919876543210", 
        "text": "Hello User 1! Check out this image.",
        "mediaUrl": "https://example.com/image.jpg",
        "mediaFilename": "promo.jpg"
      },
      { 
        "number": "919876543211", 
        "text": "Hello User 2! This is a simple text message." 
      }
    ]
  })
})
```

**Message Parameters:**
| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `number` | String | Yes | Destination number (e.g., `919876543210`). |
| `text` | String | No* | The message text/caption. *Required if no `mediaUrl`. |
| `mediaUrl` | String | No | Direct URL to an image/PDF/Video to send. |
| `mediaFilename` | String | No | Custom filename for the attachment. |

**Response:**
```json
{
  "success": true,
  "jobId": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "count": 2
}
```

---

## 8. Checking Message Job Status
The `/messages/send` endpoint responds immediately with a `jobId`. You can poll this endpoint to track real-time progress across all your phones.

**Endpoint:** `GET /messages/status/:jobId`

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/messages/status/f47ac10b-58cc-4372-a567-0e02b2c3d479", {
  method: "GET",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
```

**Response:**
```json
{
  "total": 2,
  "pending": 0,
  "processing": 0,
  "sent": 2,
  "failed": 0,
  "details": [
    {
      "toNumber": "919876543210",
      "status": "sent",
      "sentAt": "2026-05-05T09:30:00.000Z"
    }
  ]
}
```

---

## 9. Retrieving Message Logs
You can retrieve your full message history to build your own dashboard or audit logs.

**Endpoint:** `GET /messages`

**Query Parameters:**
- `status` (Optional): Filter by `pending`, `processing`, `sent`, or `failed`.
- `page` (Optional): Page number (Default: 1).
- `limit` (Optional): Messages per page (Default: 30, Max: 100).

**Example Request:**
```javascript
fetch("http://<SERVER_IP>:5005/api/v1/messages?status=failed&page=1&limit=30", {
  method: "GET",
  headers: {
    "x-api-key": "your-api-key-here"
  }
})
```

**Response:**
```json
{
  "total": 150,
  "page": 1,
  "pages": 5,
  "limit": 30,
  "messages": [
    {
      "toNumber": "919876543210",
      "messageBody": "Hello world",
      "status": "failed",
      "error": "Session logged out",
      "createdAt": "2026-05-05T12:00:00.000Z"
    }
  ]
}
```

---

## 10. Common Error Codes
The API uses standard HTTP status codes to indicate the success or failure of a request.

| Status Code | Meaning | Reason |
| :--- | :--- | :--- |
| `200 OK` | Success | The request was successful. |
| `401 Unauthorized` | Auth Failed | API key is missing, invalid, or has been **Deactivated**. |
| `403 Forbidden` | Expired | Your API key has passed its expiry date. |
| `500 Internal Error` | Server Error | An unexpected error occurred on our side. |

### Troubleshooting
- **Inactive Key**: If you see "Invalid or inactive API key", ensure the admin has not "Paused" your key from the dashboard.
- **Expired Key**: If your key is expired, you will receive a `401` error with the message "API key has expired". Contact the admin to **Renew** your access.
- **Offline Sessions**: If your sessions are listed as `connected: false`, the queue will pause your messages until you re-scan the QR code.

