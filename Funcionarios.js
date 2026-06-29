// Funcionarios.js — Lógica da ÁREA DO FUNCIONÁRIO (estilo iFood entregador).
// Cobre: cadastro, login, edição de perfil (foto/telefone/endereço/senha)
// e consulta de serviços atribuídos. A aprovação/rejeição/suspensão é
// feita pelo ADMIN (ver admin.js / aba "Funcionários").

import { auth, db, storage } from "./firebase.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    updatePassword,
    reauthenticateWithCredential,
    EmailAuthProvider
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, updateDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { criarPerfilFuncionario } from "./Db.js";

/**
 * Cadastro completo de funcionário: cria conta no Auth + perfil no
 * Firestore com status "pendente". O funcionário NÃO pode acessar o
 * sistema até ser aprovado pelo admin (ver auth.js: protegerAreaFuncionario).
 */
export async function cadastrarFuncionario({ nome, cpf, telefone, email, endereco, senha, fotoFile }) {
    const credencial = await createUserWithEmailAndPassword(auth, email, senha);
    const uid = credencial.user.uid;
    let fotoUrl = "";
    if (fotoFile) {
        fotoUrl = await enviarFotoPerfil(uid, fotoFile);
    }
    await criarPerfilFuncionario(uid, {
        nome,
        cpf,
        telefone,
        email,
        endereco,
        foto: fotoUrl
    });
    return uid;
}

export async function loginFuncionario(email, senha) {
    return signInWithEmailAndPassword(auth, email, senha);
}

export async function recuperarSenhaFuncionario(email) {
    return sendPasswordResetEmail(auth, email);
}

/**
 * Envia a foto de perfil para o Storage e retorna a URL pública.
 * Reaproveitado tanto no cadastro quanto na troca posterior de foto.
 */
export async function enviarFotoPerfil(uid, file) {
    const caminho = `funcionarios/${uid}/perfil_${Date.now()}_${file.name}`;
    const storageRef = ref(storage, caminho);
    const snapshot = await uploadBytes(storageRef, file);
    return getDownloadURL(snapshot.ref);
}

export async function atualizarFotoFuncionario(uid, file) {
    const url = await enviarFotoPerfil(uid, file);
    await updateDoc(doc(db, "usuarios", uid), { foto: url });
    return url;
}

export async function atualizarTelefoneFuncionario(uid, telefone) {
    await updateDoc(doc(db, "usuarios", uid), { telefone });
}

export async function atualizarEnderecoFuncionario(uid, endereco) {
    await updateDoc(doc(db, "usuarios", uid), { endereco });
}

/**
 * Altera a senha do funcionário logado. Exige a senha atual por
 * segurança (o Firebase obriga reautenticação para esta operação).
 */
export async function alterarSenhaFuncionario(senhaAtual, novaSenha) {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error("Sessão inválida.");
    const credential = EmailAuthProvider.credential(user.email, senhaAtual);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, novaSenha);
}