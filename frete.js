// frete.js — Logística: distância, frete, geocodificação e mapa.
// Módulo NOVO (não existia nos arquivos enviados; script.js o importava
// mas o arquivo nunca foi entregue, o que quebrava 100% do site público
// por erro de import — corrigido nesta auditoria).

// Coordenadas da sede em Belo Horizonte (ajuste para o endereço real).
export const SEDE = { lat: -19.9227, lon: -43.9451 };

export const TABELA_PRECOS = {
  "Lavagem Simples": 30,
  "Lavagem Completa": 60,
  "Higienização": 120,
  "Polimento": 250
};

/* =========================================================================
   REGRA DE FRETE (NOVA — solicitada nesta etapa)
   A cada 10 km cobra-se R$ 5,00. Ex.: 10km=R$5, 20km=R$10, 30km=R$15.
   Implementado como faixas de 10 km (arredondando para cima), e não como
   "taxa fixa + por km", porque foi assim que a regra foi especificada.
   ========================================================================= */
export function calcularFrete(distanciaKm) {
  if (!distanciaKm || distanciaKm <= 0) return 0;
  const faixasDeDezKm = Math.ceil(distanciaKm / 10);
  return faixasDeDezKm * 5;
}

/**
 * Distância em linha reta entre dois pontos geográficos (fórmula de
 * Haversine), em quilômetros.
 */
export function distanciaHaversine(lat1, lon1, lat2, lon2) {
  const R = 6371; // raio médio da Terra em km
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Estimativa simples de tempo de chegada em minutos, assumindo
 * velocidade média urbana de 30 km/h + 5 min de margem operacional.
 */
export function estimarTempoChegada(distanciaKm) {
  const minutos = (distanciaKm / 30) * 60 + 5;
  return Math.round(minutos);
}

/**
 * Busca endereço pelo CEP usando a API pública ViaCEP.
 * Lança erro com mensagem amigável se o CEP não existir.
 */
export async function buscarEnderecoPorCep(cep) {
  const cepLimpo = String(cep).replace(/\D/g, "");
  if (cepLimpo.length !== 8) {
    throw new Error("CEP inválido. Digite os 8 números do CEP.");
  }
  const resposta = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
  if (!resposta.ok) throw new Error("Não foi possível consultar o CEP agora.");
  const dados = await resposta.json();
  if (dados.erro) throw new Error("CEP não encontrado.");
  return dados;
}

/**
 * Geocodifica um endereço textual em coordenadas usando Nominatim
 * (OpenStreetMap). Usado como alternativa gratuita ao Google Geocoding,
 * já que ainda não há chave de API do Google configurada no projeto.
 */
export async function geocodificarEndereco(enderecoTexto) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(enderecoTexto)}`;
  const resposta = await fetch(url, {
    headers: { "Accept-Language": "pt-BR" }
  });
  if (!resposta.ok) throw new Error("Falha ao localizar o endereço no mapa.");
  const resultados = await resposta.json();
  if (!resultados.length) throw new Error("Endereço não encontrado no mapa.");
  return { lat: parseFloat(resultados[0].lat), lon: parseFloat(resultados[0].lon) };
}

/**
 * Geocodificação reversa: a partir de coordenadas, retorna um endereço
 * formatado em texto (usado para preencher rua/bairro a partir do GPS).
 */
export async function obterEnderecoPorCoordenadas(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`;
  const resposta = await fetch(url, {
    headers: { "Accept-Language": "pt-BR" }
  });
  if (!resposta.ok) throw new Error("Falha ao identificar o endereço pelo GPS.");
  const dados = await resposta.json();
  if (!dados.display_name) throw new Error("Endereço não encontrado para estas coordenadas.");
  return dados.display_name;
}

/**
 * Captura a localização atual do navegador via Geolocation API.
 * Rejeita com mensagem amigável em caso de negação/timeout.
 */
export function capturarLocalizacaoAtual() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Seu navegador não suporta geolocalização."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (posicao) => {
        resolve({ lat: posicao.coords.latitude, lon: posicao.coords.longitude });
      },
      () => {
        reject(new Error("Não foi possível acessar sua localização. Verifique as permissões do navegador."));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

/* =========================================================================
   MAPA (Leaflet.js)
   Usamos Leaflet em vez do Google Maps porque ainda não há uma chave de
   API do Google Maps configurada neste projeto. Quando uma chave for
   adicionada, este módulo pode ser trocado sem alterar script.js, já
   que ele só expõe criarOuAtualizarMapa() e urlRotaGoogleMaps().
   ========================================================================= */
let instanciaMapa = null;
let marcadorSede = null;
let marcadorCliente = null;

export function criarOuAtualizarMapa(elementId, pontoCliente) {
  const elemento = document.getElementById(elementId);
  if (!elemento || typeof L === "undefined") return;

  elemento.classList.add("visivel");

  if (!instanciaMapa) {
    instanciaMapa = L.map(elementId, { zoomControl: true }).setView([SEDE.lat, SEDE.lon], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap",
      maxZoom: 19
    }).addTo(instanciaMapa);

    marcadorSede = L.marker([SEDE.lat, SEDE.lon], {
      icon: L.divIcon({ className: "marcador-sede", html: "🏠", iconSize: [30, 30] })
    }).addTo(instanciaMapa).bindPopup("Lava Jato Express — Sede");
  } else {
    // Garante que o mapa redesenhe corretamente caso o container tenha
    // mudado de tamanho (ex.: troca de aba) — bug comum do Leaflet.
    setTimeout(() => instanciaMapa.invalidateSize(), 200);
  }

  if (!pontoCliente) return;

  if (marcadorCliente) {
    marcadorCliente.setLatLng([pontoCliente.lat, pontoCliente.lon]);
  } else {
    marcadorCliente = L.marker([pontoCliente.lat, pontoCliente.lon], {
      icon: L.divIcon({ className: "marcador-cliente", html: "📍", iconSize: [30, 30] })
    }).addTo(instanciaMapa).bindPopup("Seu endereço");
  }

  const grupo = L.featureGroup([marcadorSede, marcadorCliente]);
  instanciaMapa.fitBounds(grupo.getBounds(), { padding: [40, 40] });
}

/**
 * Monta a URL do Google Maps para traçar rota da sede até o cliente,
 * sem precisar de chave de API (usa o link público de directions).
 */
export function urlRotaGoogleMaps(pontoCliente) {
  if (!pontoCliente) return "https://maps.google.com";
  return `https://www.google.com/maps/dir/?api=1&origin=${SEDE.lat},${SEDE.lon}&destination=${pontoCliente.lat},${pontoCliente.lon}&travelmode=driving`;
}