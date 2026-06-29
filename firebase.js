// firebase.js
// Ponto ÚNICO de inicialização do Firebase para todo o projeto.
// TODOS os outros arquivos devem importar "app", "db", "auth", "storage"
// e "googleProvider" DESTE arquivo — nunca inicialize o Firebase em
// outro lugar, para evitar instâncias duplicadas ou projetos divergentes.
//
// CORREÇÃO IMPORTANTE (auditoria 2026-06):
// O projeto tinha DOIS configs de Firebase diferentes coexistindo
// (lava-jato-express-2b669 em firebase.js/Db.js e express-26115 em
// firebase-config.js/auth.js/login.html/agendamento.html). Isso fazia
// dados gravados por um conjunto de páginas nunca aparecerem no outro.
// Consolidado em UM ÚNICO projeto: lava-jato-express-2b669.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCrli7CUws1Yf4HdKtqoeT-knklaYjTDI0",
  authDomain: "lava-jato-express-2b669.firebaseapp.com",
  projectId: "lava-jato-express-2b669",
  storageBucket: "lava-jato-express-2b669.firebasestorage.app",
  messagingSenderId: "811300124806",
  appId: "1:811300124806:web:237866dc8f2d37a7527907"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const firebaseConfigured = true;