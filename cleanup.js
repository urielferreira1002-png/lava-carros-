// cleanup.js — Remove arquivos que não serão mais usados
import fs from 'fs';

const arquivosParaExcluir = [
    'firebase-config.js',
    'usuarios.js',
    'login adm.js',
    'agendamento.js',
    'minha_conta.html',
    'perfil.html',
    'resultados.html',
    'login_2.html',
    '7193e0bd.html',
    'cadastro.html',
    'financeiro.js',
    'fix-imports.js',  // auto-excluir
    'cleanup.js'        // auto-excluir
];

arquivosParaExcluir.forEach(arquivo => {
    if (fs.existsSync(arquivo)) {
        fs.unlinkSync(arquivo);
        console.log(`🗑️  ${arquivo} excluído`);
    } else {
        console.log(`  ⏭️  ${arquivo} já não existia`);
    }
});

console.log('\n✨ Limpeza concluída!');