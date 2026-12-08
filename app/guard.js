/* Trava de acesso e expiração da sessão.
 *
 * Roda no <head>, antes do support.js, e é síncrono de propósito: a
 * verificação antes vivia no componentDidMount e dependia do React montar.
 * Com o CDN fora do ar, nada redirecionava e a tela ficava aberta.
 *
 * Duas regras:
 *   1. Sessão parada por mais de 30 minutos cai e volta ao login. Antes a
 *      regra era "recarregou, saiu" — e no celular o gesto de puxar para
 *      atualizar deslogava a pessoa no meio do uso. O que a regra queria
 *      proteger (aparelho largado aberto) fica coberto pelo tempo parado;
 *      fechar a aba continua encerrando tudo, porque a sessão mora no
 *      sessionStorage.
 *   2. Sem sessão guardada, vai para o login antes mesmo de pedir o React.
 *
 * A sessão mora no sessionStorage: fechou a aba, acabou. Quem decide se
 * ela vale é o `exigirSessao`, que fala com o Supabase; a RLS continua
 * sendo a trava real.
 */
(function () {
  'use strict';

  var CHAVE = 'casa-em-ordem-sessao';

  function tipoDeNavegacao() {
    try {
      var e = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (e && e.type) return e.type;
      // navegadores antigos
      if (performance.navigation) return performance.navigation.type === 1 ? 'reload' : 'navigate';
    } catch (e) {}
    return 'navigate';
  }

  var CHAVE_USO = 'casa-em-ordem-ultimo-uso';
  var PARADO_MAX = 30 * 60 * 1000;

  function agora() { return Date.now(); }
  function ultimoUso() {
    try { return Number(window.sessionStorage.getItem(CHAVE_USO)) || 0; } catch (e) { return 0; }
  }
  function marcarUso() {
    try { window.sessionStorage.setItem(CHAVE_USO, String(agora())); } catch (e) {}
  }
  function derrubar() {
    try { window.sessionStorage.removeItem(CHAVE); } catch (e) {}
  }

  var parado = ultimoUso() && (agora() - ultimoUso() > PARADO_MAX);
  if (parado) derrubar();
  // `tipoDeNavegacao` segue aqui para quem precisar distinguir recarga
  void tipoDeNavegacao;

  var pagina = location.pathname.split('/').pop();
  if (pagina === '' || pagina === 'index.html' || pagina === 'index') return;

  var bruto = null;
  try {
    bruto = window.sessionStorage.getItem(CHAVE);
  } catch (e) {
    bruto = null; // navegação privada ou storage bloqueado
  }

  var temSessao = false;
  if (bruto) {
    try {
      var s = JSON.parse(bruto);
      // Basta ter com o que renovar: um access_token vencido ainda vira
      // sessão válida pelo refresh. Barrar aqui deslogaria à toa.
      temSessao = !!(s && (s.access_token || s.refresh_token));
    } catch (e) {
      temSessao = false;
    }
  }

  if (!temSessao) { window.location.replace('index.html'); return; }

  // Uso conta a cada toque ou tecla, no máximo uma escrita a cada 20s.
  marcarUso();
  var ultimaMarca = agora();
  function aoUsar() {
    if (agora() - ultimaMarca < 20000) return;
    ultimaMarca = agora();
    marcarUso();
  }
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, aoUsar, { passive: true });
  });
  // Aba aberta e esquecida: confere a cada minuto e, passou do limite, sai.
  setInterval(function () {
    if (agora() - ultimoUso() > PARADO_MAX) {
      derrubar();
      window.location.replace('index.html');
    }
  }, 60000);
})();
