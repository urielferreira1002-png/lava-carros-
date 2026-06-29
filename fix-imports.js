// fix-imports.js — Corrige automaticamente todos os imports do projeto
import fs from 'fs';
import path from 'path';

const correcoes = {
    'script.js': [
        { de: './js/Db.js', para: './Db.js' },
        { de: './js/frete.js', para: './frete.js' }
    ],
    'Funcionarios.js': [
        { de: './js/firebase.js', para: './firebase.js' },
        { de: './js/Db.js', para: './Db.js' }
    ],
    'Funcionario app.js': [
        { de: './js/auth.js', para: './auth.js' },
        { de: './funcionarios.js', para: './Funcionarios.js' },
        { de: './js/Db.js', para: './Db.js' },
        { de: './js/frete.js', para: './frete.js' }
    ],
    'rastreio.js': [
        { de: './firebase-config.js', para: './firebase.js' },
        { de: './js/frete.js', para: './frete.js' },
        { de: '10.8.0', para: '10.12.2' }
    ],
    'tema.js': [
        { de: './firebase-config.js', para: './firebase.js' },
        { de: '10.8.0', para: '10.12.2' }
    ],
    'Db.js': [
        { de: './js/firebase.js', para: './firebase.js' }
    ],
    'financeiro.js': [
        { de: './firebase-config.js', para: './firebase.js' },
        { de: '10.8.0', para: '10.12.2' }
    ]
};

let totalCorrecoes = 0;

Object.entries(correcoes).forEach(([arquivo, regras]) => {
    if (!fs.existsSync(arquivo)) {
        console.log(`⚠️  ${arquivo} não encontrado`);
        return;
    }
    
    let conteudo = fs.readFileSync(arquivo, 'utf8');
    let alterado = false;
    
    regras.forEach(({ de, para }) => {
        if (conteudo.includes(de)) {
            conteudo = conteudo.replaceAll(de, para);
            alterado = true;
            console.log(`  ✅ ${de} → ${para}`);
            totalCorrecoes++;
        }
    });
    
    if (alterado) {
        fs.writeFileSync(arquivo, conteudo);
        console.log(`✔️  ${arquivo} atualizado\n`);
    } else {
        console.log(`  ⏭️  ${arquivo} já estava correto\n`);
    }
});

console.log(`\n🎉 ${totalCorrecoes} correções aplicadas!`);