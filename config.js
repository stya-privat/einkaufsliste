// Firebase-Konfiguration für das gemeinsame Synchronisieren (öffentliche Web-Konfiguration, kein Geheimnis).
// Zugriff wird über firestore.rules und den Haushalts-Code geschützt.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyC-e5wlALjWHZf8H1gpbhdv1iwBex5LmGw",
  authDomain: "einkaufsliste-87fe0.firebaseapp.com",
  projectId: "einkaufsliste-87fe0",
  storageBucket: "einkaufsliste-87fe0.firebasestorage.app",
  messagingSenderId: "847644144545",
  appId: "1:847644144545:web:2aa0ee475104c02defd1e0"
};

// Dropbox für den Bereich „Dokumente“: App-Key der eigenen Dropbox-App (öffentlich, kein Geheimnis; siehe DOKUMENTE.md).
// Leer lassen = App-Key wird einmalig in der App eingegeben.
window.DROPBOX_APP_KEY = "nwgakeh1x0t4vuf";
