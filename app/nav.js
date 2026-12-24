/* Casa em Ordem — navegação: menu lateral, seletor PF/PJ e roteamento.
 *
 * O bundle compilado do design system continua intocado. Três amarrações:
 *
 *  1. `NAV_ITEMS` é um array exportado, e é a MESMA referência que o
 *     Sidebar percorre. Trocar de ambiente reescreve o conteúdo do array
 *     no lugar (length = 0 + push), nunca o substitui — substituir
 *     deixaria o Sidebar preso no array antigo.
 *
 *  2. `NS.Sidebar` é interceptado. O seletor de ambiente precisa ficar
 *     ENTRE a marca e a navegação, e o componente compilado não é
 *     composável nesse ponto. A versão daqui copia os estilos dele valor
 *     por valor, dos mesmos tokens, e acrescenta o seletor — então o
 *     visual é o mesmo e nenhuma página precisou mudar de HTML.
 *
 *  3. O roteamento mora aqui, e não em cada página. Antes cada tela tinha
 *     a sua cópia do mapa de destinos; com dois ambientes isso viraria
 *     dezesseis cópias para esquecer de atualizar.
 *
 * O hambúrguer é SVG inline porque o mapa de ícones do bundle é privado — o
 * traço copia o mesmo Lucide do resto: 24x24, stroke 1.75, pontas e
 * junções arredondadas.
 *
 * Carrega depois do _ds_bundle.js.
 */
(function () {
  'use strict';

  // O <helmet> injeta os <script> de forma dinâmica, então este arquivo e o
  // bundle do design system carregam fora de ordem — às vezes um, às vezes
  // o outro primeiro. Em vez de torcer, o namespace é criado aqui (o bundle
  // reaproveita o objeto que já existir) e a atribuição de NAV_ITEMS é
  // interceptada: a aba entra no array assim que ele aparece, venha antes
  // ou depois.
  var NS = window.CasaEmOrdemDesignSystem_c16053 =
           window.CasaEmOrdemDesignSystem_c16053 || {};

  // O React só chega depois; nada aqui pode depender dele agora, então os
  // componentes o procuram na hora de renderizar.
  function R() { return window.React; }
  function h() {
    var React = R();
    return React.createElement.apply(React, arguments);
  }

  // ----------------------------------------------------- os dois menus
  /* Benefícios e Futuro não aparecem no PJ de propósito: vale-refeição e
   * cofrinho são conceitos da casa, não da empresa. Já Entradas, Saídas,
   * Dívidas e Faturas são as mesmas telas nos dois lados — elas filtram
   * por ambiente desde que o banco passou a separar PF de PJ — e mudam só
   * de nome, porque "receita" e "entrada" são a mesma coisa com a roupa
   * de cada mundo.
   */
  var MENUS = {
    pf: [
      { id: 'resumo',     label: 'Resumo',     icon: 'layout-dashboard', pagina: 'Resumo.dc.html' },
      { id: 'entradas',   label: 'Entradas',   icon: 'arrow-down-left',  pagina: 'Entradas.dc.html' },
      { id: 'saidas',     label: 'Saídas',     icon: 'arrow-up-right',   pagina: 'Saídas.dc.html' },
      { id: 'dividas',    label: 'Dívidas',    icon: 'hand-coins',       pagina: 'Dívidas.dc.html' },
      { id: 'futuro',     label: 'Futuro',     icon: 'piggy-bank',       pagina: 'Futuro.dc.html' },
      { id: 'faturas',    label: 'Faturas',    icon: 'receipt-text',     pagina: 'Faturas.dc.html' },
      { id: 'beneficios', label: 'Benefícios', icon: 'wallet',           pagina: 'Benefícios.dc.html' },
      { id: 'contatos',   label: 'Contatos',   icon: 'user-round',       pagina: 'Contatos.dc.html' },
    ],
    pj: [
      { id: 'painel',     label: 'Painel',      icon: 'layout-dashboard', pagina: 'Empresa.dc.html' },
      // módulo por casa: só aparece onde casas.modulo_servicos está ligado
      { id: 'servicos',   label: 'Serviços',    icon: 'calendar',         pagina: 'Serviços.dc.html', modulo: 'modulo_servicos' },
      { id: 'entradas',   label: 'Receitas',    icon: 'arrow-down-left',  pagina: 'Entradas.dc.html' },
      { id: 'saidas',     label: 'Despesas',    icon: 'arrow-up-right',   pagina: 'Saídas.dc.html' },
      { id: 'faturas',    label: 'Cartões',     icon: 'receipt-text',     pagina: 'Faturas.dc.html' },
      { id: 'dividas',    label: 'Empréstimos', icon: 'hand-coins',       pagina: 'Dívidas.dc.html' },
      { id: 'contatos',   label: 'Contatos',    icon: 'user-round',       pagina: 'Contatos.dc.html' },
    ],
  };

  /* Páginas exclusivas de um ambiente: estar nelas JÁ é a resposta. Quatro
   * telas (Entradas, Saídas, Dívidas e Faturas) servem aos dois, e só
   * nessas é que vale o que ficou guardado. */
  var SO_DE = (function () {
    var mapa = {};
    Object.keys(MENUS).forEach(function (amb) {
      MENUS[amb].forEach(function (i) {
        mapa[i.pagina] = mapa[i.pagina] === undefined || mapa[i.pagina] === amb ? amb : null;
      });
    });
    return mapa;
  })();

  function paginaAtual() {
    try { return decodeURIComponent(location.pathname.split('/').pop() || ''); }
    catch (e) { return ''; }
  }

  /* Módulos ligados por casa (hoje, a agenda de serviços). A resposta do
   * servidor demora; o que veio da última vez fica no sessionStorage para o
   * item não piscar a cada tela. Esconder o item é só não oferecer: quem
   * barra é a RLS. */
  var CHAVE_MODULOS = 'casa-em-ordem-modulos';
  function modulosGuardados() {
    try { return JSON.parse(window.sessionStorage.getItem(CHAVE_MODULOS) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function temModulo(m) {
    var p = (typeof permissoes !== 'undefined' && permissoes) || modulosGuardados();
    return !!p[m];
  }
  function menuDe(ambiente) {
    return (MENUS[ambiente] || MENUS.pf).filter(function (i) { return !i.modulo || temModulo(i.modulo); });
  }

  function guardado() {
    var Casa = window.Casa;
    if (Casa && Casa.ambiente) return Casa.ambiente.atual();
    try {
      var g = window.sessionStorage.getItem('casa-em-ordem-ambiente');
      return g === 'pj' ? 'pj' : 'pf';
    } catch (e) { return 'pf'; }
  }

  /* A URL manda sobre o que está guardado. Abrir o painel da empresa por
   * link, favorito ou aba restaurada tem de trazer o menu da empresa já na
   * primeira pintura — não depois que a tela carregar e corrigir sozinha.
   */
  function ambienteAtual() {
    var exclusivo = SO_DE[paginaAtual()];
    if (exclusivo) {
      var Casa = window.Casa;
      if (Casa && Casa.ambiente && Casa.ambiente.atual() !== exclusivo) {
        Casa.ambiente.definir(exclusivo);
      }
      return exclusivo;
    }
    return guardado();
  }

  /* Reescreve o conteúdo do array NO LUGAR: o Sidebar compilado guardou
   * esta referência, e trocá-la por outra o deixaria mostrando o menu
   * antigo para sempre. */
  function aplicarMenu(itens, ambiente) {
    if (!Array.isArray(itens)) return itens;
    var novos = menuDe(ambiente);
    itens.length = 0;
    for (var i = 0; i < novos.length; i++) itens.push(novos[i]);
    return itens;
  }

  var itensGuardados = NS.NAV_ITEMS;
  Object.defineProperty(NS, 'NAV_ITEMS', {
    configurable: true,
    enumerable: true,
    get: function () { return itensGuardados; },
    set: function (v) { itensGuardados = v; aplicarMenu(v, ambienteAtual()); },
  });
  if (!Array.isArray(itensGuardados)) itensGuardados = [];
  aplicarMenu(itensGuardados, ambienteAtual());

  // ------------------------------------------------------- roteamento
  function paginaDe(id, ambiente) {
    var lista = MENUS[ambiente || ambienteAtual()] || MENUS.pf;
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].id === id) return lista[i].pagina;
    }
    return null;
  }

  function irPara(id) {
    var pagina = paginaDe(id);
    if (pagina) window.location.href = pagina;
  }

  /* Trocar de ambiente não é trocar um rótulo: o menu muda, a tela muda e
   * os dados são outros. Por isso navega — o que também resolve o
   * re-render, já que o array do menu vive fora do React. */
  function trocarAmbiente(novo) {
    if (novo !== 'pf' && novo !== 'pj') return;
    if (novo === ambienteAtual()) return;
    if (window.Casa && window.Casa.ambiente) window.Casa.ambiente.definir(novo);
    else {
      try { window.sessionStorage.setItem('casa-em-ordem-ambiente', novo); } catch (e) {}
    }
    aplicarMenu(itensGuardados, novo);
    window.location.href = (MENUS[novo][0] || {}).pagina || 'Resumo.dc.html';
  }

  // -------------------------------------------------- permissão de PJ
  /* Quem autoriza é a RLS; isto aqui só evita oferecer o que não abre. A
   * resposta vem do servidor e demora, então o seletor aparece quando ela
   * chega — via evento, para o React saber que precisa redesenhar. */
  var EVENTO = 'casa:permissoes';
  var permissoes = null;

  function pedirPermissoes() {
    if (permissoes || !window.Casa || !window.Casa.casaAtual) return;
    window.Casa.casaAtual().then(function (casa) {
      permissoes = casa || {};
      try {
        window.sessionStorage.setItem(CHAVE_MODULOS, JSON.stringify({ modulo_servicos: !!permissoes.modulo_servicos }));
      } catch (e) {}
      aplicarMenu(itensGuardados, ambienteAtual());
      if (barraEl) montarBarra();
      window.dispatchEvent(new CustomEvent(EVENTO, { detail: permissoes }));
    }).catch(function () { /* sem rede: segue sem o seletor */ });
  }

  function usarPermissoes() {
    var React = R();
    var par = React.useState(permissoes);
    var valor = par[0], setValor = par[1];
    React.useEffect(function () {
      function ao(e) { setValor(e.detail); }
      window.addEventListener(EVENTO, ao);
      // A resposta pode ter chegado entre o primeiro desenho e este efeito:
      // sem esta linha o evento passava antes de haver quem ouvisse, e o
      // seletor PF/PJ não aparecia.
      if (permissoes) setValor(permissoes);
      pedirPermissoes();
      return function () { window.removeEventListener(EVENTO, ao); };
    }, []);
    return valor || {};
  }

  // ----------------------------------------------------------- hambúrguer
  function MenuButton(props) {
    var tamanho = props.size || 40;
    return h('button', {
      type: 'button',
      onClick: props.onClick,
      'aria-label': 'Abrir menu',
      'aria-haspopup': 'menu',
      style: {
        width: tamanho, height: tamanho, flexShrink: 0, padding: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', borderRadius: 'var(--radius-control)',
        border: '1px solid var(--border-default)',
        background: 'var(--surface-card)', color: 'var(--text-primary)'
      }
    }, h('svg', {
      width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none',
      stroke: 'currentColor', strokeWidth: 1.75,
      strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': true, style: { display: 'block' }
    },
      h('path', { key: 'a', d: 'M4 6h16' }),
      h('path', { key: 'b', d: 'M4 12h16' }),
      h('path', { key: 'c', d: 'M4 18h16' })
    ));
  }

  // ----------------------------------------------------------- animação
  var CSS_ID = 'casa-nav-css';
  function garantirCss() {
    if (document.getElementById(CSS_ID)) return;
    var el = document.createElement('style');
    el.id = CSS_ID;
    el.textContent =
      '@keyframes casa-drawer-in{from{transform:translateX(-100%)}to{transform:none}}' +
      '@keyframes casa-veu-in{from{opacity:0}to{opacity:1}}' +
      '@media (prefers-reduced-motion:reduce){' +
        '.casa-drawer,.casa-veu{animation:none!important}}';
    document.head.appendChild(el);
  }

  // ------------------------------------------------ seletor PF / PJ
  /* Controle segmentado, não um menu suspenso: são duas opções e o estado
   * precisa ficar lido de relance — a pessoa tem de saber em qual dinheiro
   * está mexendo sem procurar. Fica logo abaixo da marca, com peso menor
   * que ela, para não brigar pela atenção.
   */
  function SeletorAmbiente(props) {
    var atual = props.ambiente || ambienteAtual();
    var Icon = (window.CasaEmOrdemDesignSystem_c16053 || {}).Icon;

    function Opcao(chave, rotulo, icone, descricao) {
      var ativo = atual === chave;
      return h('button', {
        key: chave,
        type: 'button',
        className: 'casa-foco',
        onClick: function () { trocarAmbiente(chave); },
        'aria-pressed': ativo,
        title: descricao,
        style: {
          flex: 1, minWidth: 0, height: 34,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          border: 'none', cursor: ativo ? 'default' : 'pointer',
          borderRadius: 'calc(var(--radius-control) - 3px)',
          background: ativo ? 'var(--surface-card)' : 'transparent',
          color: ativo ? 'var(--emerald-800)' : 'var(--text-secondary)',
          boxShadow: ativo ? 'var(--shadow-card)' : 'none',
          fontFamily: 'var(--font-body)',
          fontSize: 'var(--fs-small)',
          fontWeight: ativo ? 700 : 500,
          transition: 'background var(--dur-fast) var(--ease-standard)',
        },
      },
        Icon ? h(Icon, { key: 'i', name: icone, size: 15, strokeWidth: ativo ? 2.2 : 1.75 }) : null,
        h('span', { key: 'r' }, rotulo)
      );
    }

    return h('div', {
      role: 'group',
      'aria-label': 'Ambiente',
      style: {
        display: 'flex', gap: 3, padding: 3,
        borderRadius: 'var(--radius-control)',
        background: 'var(--surface-sunken)',
      },
    },
      Opcao('pf', 'Pessoal', 'house', 'Finanças pessoais e da família'),
      Opcao('pj', 'Empresa', 'briefcase', 'Finanças da atividade profissional')
    );
  }


  // ----------------------------------------------------- sair e rodapé
  function irConfiguracoes() { window.location.href = 'Configurações.dc.html'; }

  /** Encerra a sessão no servidor e no aparelho. Celular dividido com a
   *  família precisa disto: antes não havia como sair. */
  function sair() {
    if (!window.confirm('Sair do Casa em Ordem neste aparelho?')) return;
    try { window.sessionStorage.removeItem('casa-em-ordem-ambiente'); } catch (e) {}
    try { window.sessionStorage.removeItem(CHAVE_MODULOS); } catch (e) {}
    if (window.Casa && window.Casa.auth) window.Casa.auth.sair();
    else window.location.replace('index.html');
  }

  function estiloRodape(ativo) {
    return {
      display: 'flex', alignItems: 'center', gap: 12,
      height: 44, padding: '0 12px',
      borderRadius: 'var(--radius-control)',
      border: 'none', cursor: 'pointer', textAlign: 'left',
      fontFamily: 'var(--font-body)', fontSize: 14,
      fontWeight: ativo ? 700 : 500,
      background: ativo ? 'var(--color-primary-soft)' : 'transparent',
      color: ativo ? 'var(--emerald-800)' : 'var(--text-secondary)',
    };
  }

  // "log-out" não está no mapa de ícones do bundle: SVG próprio, mesmo traço.
  var SVG_SAIR = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>';
  function IconeSair() {
    return h('span', { style: { display: 'inline-flex' }, dangerouslySetInnerHTML: { __html: SVG_SAIR } });
  }

  // --------------------------------------------------------- sidebar
  /* Cópia fiel do Sidebar compilado — mesmos tokens, mesmas medidas — com
   * o seletor entre a marca e a navegação. Reimplementar foi a saída
   * porque o componente do bundle não aceita conteúdo no meio dele, e a
   * alternativa (empilhar o seletor acima da marca) deixaria o seletor
   * disputando o topo com o nome do produto.
   *
   * O seletor só aparece para quem tem os dois ambientes. Esconder botão
   * não é controle de acesso — quem barra continua sendo a RLS —, é só não
   * oferecer o que não abre.
   */
  function Sidebar(props) {
    var React = R();
    var NSb = window.CasaEmOrdemDesignSystem_c16053 || {};
    var Icon = NSb.Icon;
    var perm = usarPermissoes();
    var amb = ambienteAtual();
    var itens = NS.NAV_ITEMS || [];
    var ativo = props.active || (itens[0] || {}).id;

    function ItemMenu(item) {
      var eAtivo = item.id === ativo;
      return h('button', {
        key: item.id,
        type: 'button',
        className: 'casa-foco',
        'aria-current': eAtivo ? 'page' : undefined,
        onClick: function () { if (props.onSelect) props.onSelect(item.id); },
        style: {
          display: 'flex', alignItems: 'center', gap: 12,
          height: 44, padding: '0 12px',
          borderRadius: 'var(--radius-control)',
          border: 'none', cursor: 'pointer', textAlign: 'left',
          fontFamily: 'var(--font-body)', fontSize: 14,
          fontWeight: eAtivo ? 700 : 500,
          background: eAtivo ? 'var(--color-primary-soft)' : 'transparent',
          color: eAtivo ? 'var(--emerald-800)' : 'var(--text-secondary)',
        },
      },
        Icon ? h(Icon, { name: item.icon, size: 19, strokeWidth: eAtivo ? 2 : 1.75 }) : null,
        item.label
      );
    }

    return h('aside', {
      style: Object.assign({
        width: 'var(--sidebar-w)', flexShrink: 0,
        display: 'flex', flexDirection: 'column', gap: 20,
        padding: '28px 16px',
        background: 'var(--surface-card)',
        borderRight: '1px solid var(--border-default)',
        minHeight: '100%',
      }, props.style || {}),
    },
      // marca
      h('div', {
        key: 'marca',
        style: { display: 'flex', alignItems: 'center', gap: 10, padding: '0 8px' },
      },
        h('span', {
          key: 'i',
          style: {
            width: 34, height: 34, borderRadius: 10,
            background: 'var(--color-primary)', color: '#fff',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          },
        }, Icon ? h(Icon, { name: 'house', size: 18, strokeWidth: 2 }) : null),
        h('span', {
          key: 'n',
          style: {
            fontFamily: 'var(--font-display)', fontWeight: 800,
            fontSize: 16, letterSpacing: '-0.015em',
          },
        }, 'Casa em Ordem')
      ),

      perm.pode_pj ? h(SeletorAmbiente, { key: 'sel', ambiente: amb }) : null,

      h('nav', {
        key: 'nav',
        'aria-label': amb === 'pj' ? 'Seções da empresa' : 'Seções pessoais',
        style: { display: 'flex', flexDirection: 'column', gap: 2 },
      }, itens.map(ItemMenu)),

      h('div', {
        key: 'pe',
        style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 2 },
      },
        // Nenhuma tela passava `onSettings` ao menu do desktop, e o item
        // não fazia nada. O destino é sempre o mesmo, então mora aqui.
        h('button', {
          key: 'cfg',
          type: 'button',
          className: 'casa-foco',
          'aria-current': ativo === 'config' ? 'page' : undefined,
          onClick: props.onSettings || irConfiguracoes,
          style: estiloRodape(ativo === 'config'),
        },
          Icon ? h(Icon, { name: 'settings', size: 19 }) : null,
          'Configurações'
        ),
        h('button', {
          key: 'sair',
          type: 'button',
          className: 'casa-foco',
          onClick: sair,
          style: estiloRodape(false),
        },
          h(IconeSair, { key: 'i' }),
          'Sair'
        )
      )
    );
  }

  // O bundle pode carregar depois deste arquivo: a interceptação garante
  // que a versão com seletor vença, venha ela antes ou depois.
  var SidebarDoBundle = NS.Sidebar;
  Object.defineProperty(NS, 'Sidebar', {
    configurable: true,
    enumerable: true,
    get: function () { return Sidebar; },
    set: function (v) { SidebarDoBundle = v; },
  });

  // ----------------------------------------------------------- menu
  function NavDrawer(props) {
    var aberto = !!props.open;
    var fechar = props.onClose;

    R().useEffect(function () {
      if (!aberto) return;
      garantirCss();
      function naTecla(e) { if (e.key === 'Escape' && fechar) fechar(); }
      document.addEventListener('keydown', naTecla);
      // trava a rolagem do fundo enquanto o menu está aberto
      var antes = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return function () {
        document.removeEventListener('keydown', naTecla);
        document.body.style.overflow = antes;
      };
    }, [aberto, fechar]);

    if (!aberto) return null;

    function ir(id) {
      if (fechar) fechar();
      if (props.onSelect) props.onSelect(id);
    }
    function configurar() {
      if (fechar) fechar();
      if (props.onSettings) props.onSettings();
    }

    return h('div', {
      className: 'casa-veu',
      role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu',
      onClick: fechar,
      style: {
        position: 'fixed', inset: 0, zIndex: 80, display: 'flex',
        background: 'rgba(34,38,43,0.45)', animation: 'casa-veu-in .18s ease-out'
      }
    },
      h('div', {
        className: 'casa-drawer',
        onClick: function (e) { e.stopPropagation(); },
        style: {
          position: 'relative', width: 'min(84vw, 300px)', height: '100%',
          animation: 'casa-drawer-in .22s cubic-bezier(.2,.8,.3,1)',
          boxShadow: '0 0 40px rgba(34,38,43,.18)'
        }
      },
        // o próprio Sidebar do design system: o menu nasce com o visual certo
        // e ganha qualquer aba nova sem precisar de manutenção aqui.
        h(NS.Sidebar, {
          active: props.active,
          onSelect: ir,
          onSettings: configurar,
          style: {
            width: '100%', height: '100%', borderRight: 'none',
            overflowY: 'auto', boxSizing: 'border-box'
          }
        }),
        h('div', { style: { position: 'absolute', top: 24, right: 12, zIndex: 1 } },
          h(NS.IconButton, {
            icon: 'x', label: 'Fechar menu', size: 36, bordered: true, onClick: fechar
          }))
      )
    );
  }


  // ===================================================== barra do celular
  /* No celular o menu ficava atrás do hambúrguer: duas batidas para trocar
   * de tela, e a ação mais comum (lançar) rolava para fora da vista. A
   * barra fica no rodapé, ao alcance do polegar, com as quatro telas mais
   * usadas e um "Mais" para o resto. É DOM puro, montado uma vez por
   * página, para não depender de cada tela lembrar de incluí-la.
   *
   * O ponto de corte é o mesmo das telas (900px): acima disso o menu
   * lateral já está à vista.
   */
  var PATHS = {
    'layout-dashboard': '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    'arrow-down-left': '<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
    'arrow-up-right': '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    'receipt-text': '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>',
    'hand-coins': '<circle cx="16" cy="9" r="3"/><path d="M3 15h3l4 2h4a2 2 0 0 1 0 4H8"/><path d="M14 19l6-3a2 2 0 0 1 2 3l-6 4H3"/>',
    'piggy-bank': '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/>',
    'wallet': '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    'settings': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    'sair': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    'mais': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'calendar': '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    'user-round': '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
    'troca': '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  };
  function svg(nome, tam) {
    return '<svg width="' + (tam || 22) + '" height="' + (tam || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PATHS[nome] || '') + '</svg>';
  }

  var BARRA_CSS_ID = 'casa-barra-css';
  function cssBarra() {
    if (document.getElementById(BARRA_CSS_ID)) return;
    var el = document.createElement('style');
    el.id = BARRA_CSS_ID;
    el.textContent = [
      '.casa-barra,.casa-fab,.casa-folha-veu{display:none}',
      '@media (max-width:899px){',
      /* O runtime fixa html, body e a raiz em height:100%: o conteúdo
       * transborda dessa altura e o padding do body ficava no meio da
       * página, não no fim, e a barra cobria o final. Altura automática
       * faz o espaço reservado cair depois do último cartão. */
      'html,body,#dc-root,#dc-root>.sc-host{height:auto!important;min-height:100%}',
      'body{padding-bottom:calc(68px + env(safe-area-inset-bottom))}',
      /* com o botão flutuante à vista, mais folga no fim para ele não
       * ficar em cima do último cartão */
      'body:has(> .casa-fab:not([hidden])){padding-bottom:calc(140px + env(safe-area-inset-bottom))}',
      /* Formulário em janela (as telas abrem com position:fixed;inset:0) ou
       * campo em edição com o teclado aberto: a barra e o botão + saem da
       * frente, senão cobrem o fim do formulário e o botão de salvar. */
      'body:has([style*="position: fixed"][style*="inset: 0"]) .casa-barra,',
      'body:has([style*="position: fixed"][style*="inset: 0"]) .casa-fab,',
      'body:has(:is(input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,select):focus) .casa-barra,',
      'body:has(:is(input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,select):focus) .casa-fab{display:none!important}',
      '.casa-barra{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:70;',
      'background:var(--surface-card);border-top:1px solid var(--border-default);',
      'padding:0 4px env(safe-area-inset-bottom);box-shadow:0 -6px 20px rgba(34,38,43,.06)}',
      '.casa-barra a,.casa-barra button{flex:1;min-width:0;height:64px;display:flex;flex-direction:column;',
      'align-items:center;justify-content:center;gap:3px;border:none;background:none;cursor:pointer;',
      'text-decoration:none;color:var(--text-secondary);font-family:var(--font-body);font-size:11px;font-weight:600;',
      '-webkit-tap-highlight-color:transparent;padding:0;margin:0;line-height:1.2;box-sizing:border-box}',
      '.casa-barra [aria-current=page]{color:var(--emerald-800)}',
      '.casa-barra [aria-current=page] .casa-barra-ico{background:var(--color-primary-soft)}',
      '.casa-barra-ico{display:flex;align-items:center;justify-content:center;width:52px;height:30px;border-radius:999px}',
      '.casa-fab{display:flex;position:fixed;right:16px;bottom:calc(80px + env(safe-area-inset-bottom));z-index:71;',
      'height:56px;padding:0 20px 0 16px;gap:8px;align-items:center;border:none;border-radius:999px;cursor:pointer;',
      'background:var(--color-primary);color:#fff;font-family:var(--font-body);font-size:15px;font-weight:700;',
      'box-shadow:0 8px 24px rgba(15,94,77,.35)}',
      '.casa-fab[hidden]{display:none}',
      '.casa-folha-veu.aberta{display:flex;position:fixed;inset:0;z-index:90;background:rgba(34,38,43,.45);align-items:flex-end}',
      '.casa-folha{width:100%;background:var(--surface-card);border-radius:20px 20px 0 0;',
      'padding:10px 12px calc(16px + env(safe-area-inset-bottom));box-sizing:border-box;',
      'animation:casa-folha-in .2s cubic-bezier(.2,.8,.3,1)}',
      '.casa-folha-alca{width:40px;height:4px;border-radius:2px;background:var(--border-strong);margin:4px auto 12px}',
      '.casa-folha a,.casa-folha button{display:flex;align-items:center;gap:14px;width:100%;height:52px;padding:0 12px;',
      'border:none;background:none;border-radius:12px;text-decoration:none;color:var(--text-primary);',
      'font-family:var(--font-body);font-size:16px;font-weight:500;cursor:pointer;box-sizing:border-box}',
      '.casa-folha a[aria-current=page]{background:var(--color-primary-soft);color:var(--emerald-800);font-weight:700}',
      '.casa-folha hr{border:none;border-top:1px solid var(--border-default);margin:6px 0}',
      '.casa-folha .casa-sair{color:var(--color-alert)}',
      '}',
      '@keyframes casa-folha-in{from{transform:translateY(100%)}to{transform:none}}',
      '@media (prefers-reduced-motion:reduce){.casa-folha{animation:none}}',
    ].join('');
    document.head.appendChild(el);
  }

  function paginaAtual() {
    try { return decodeURIComponent(location.pathname.split('/').pop() || ''); }
    catch (e) { return location.pathname.split('/').pop() || ''; }
  }
  function mesmaPagina(a, b) {
    var x = String(a || '').replace(/\.html$/, ''), y = String(b || '').replace(/\.html$/, '');
    return x === y;
  }

  var barraEl = null, folhaEl = null, fabEl = null;

  function montarBarra() {
    var pag = paginaAtual();
    if (!pag || pag === 'index.html' || pag === 'index') return;
    if (!document.body) return;
    cssBarra();
    var amb = ambienteAtual();
    var itens = menuDe(amb);
    var principais = itens.slice(0, 4);
    var resto = itens.slice(4);

    if (barraEl) barraEl.remove();
    /* O runtime pode carregar este arquivo duas vezes (cabeçalho e
       helmet). Cada cópia montava a própria barra e o próprio botão +, e
       a tela que trocava a ação depois do carregamento ficava com dois
       botões empilhados. Agora há uma barra só, e o botão + e a ação dele
       são compartilhados entre as cópias (window.__casaAcao). */
    Array.prototype.forEach.call(document.querySelectorAll('body > .casa-barra'), function (el) { el.remove(); });
    barraEl = document.createElement('nav');
    barraEl.className = 'casa-barra';
    barraEl.setAttribute('aria-label', 'Navegação principal');
    var html = principais.map(function (i) {
      var atual = mesmaPagina(pag, i.pagina) ? ' aria-current="page"' : '';
      return '<a href="' + encodeURI(i.pagina) + '"' + atual + '><span class="casa-barra-ico">' + svg(i.icon) + '</span>' + i.label + '</a>';
    }).join('');
    var noResto = resto.some(function (i) { return mesmaPagina(pag, i.pagina); }) || mesmaPagina(pag, 'Configurações.dc.html');
    html += '<button type="button" data-mais' + (noResto ? ' aria-current="page"' : '') + ' aria-haspopup="dialog"><span class="casa-barra-ico">' + svg('mais') + '</span>Mais</button>';
    barraEl.innerHTML = html;
    barraEl.querySelector('[data-mais]').addEventListener('click', function () { abrirFolha(resto); });
    document.body.appendChild(barraEl);

    if (!fabEl) fabEl = document.querySelector('body > .casa-fab');
    if (!fabEl) {
      fabEl = document.createElement('button');
      fabEl.type = 'button';
      fabEl.className = 'casa-fab casa-foco';
      fabEl.hidden = true;
      fabEl.addEventListener('click', function () { var a = window.__casaAcao; if (a && a.aoTocar) a.aoTocar(); });
      document.body.appendChild(fabEl);
    }
    desenharFab();
  }

  function abrirFolha(resto) {
    var pag = paginaAtual();
    if (!folhaEl) {
      folhaEl = document.createElement('div');
      folhaEl.className = 'casa-folha-veu';
      folhaEl.setAttribute('role', 'dialog');
      folhaEl.setAttribute('aria-modal', 'true');
      folhaEl.setAttribute('aria-label', 'Mais opções');
      folhaEl.addEventListener('click', function (e) { if (e.target === folhaEl) fecharFolha(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharFolha(); });
      document.body.appendChild(folhaEl);
    }
    var perm = permissoes || {};
    var amb = ambienteAtual();
    var html = '<div class="casa-folha"><div class="casa-folha-alca"></div>';
    html += resto.map(function (i) {
      return '<a href="' + encodeURI(i.pagina) + '"' + (mesmaPagina(pag, i.pagina) ? ' aria-current="page"' : '') + '>' + svg(i.icon) + i.label + '</a>';
    }).join('');
    if (perm.pode_pj) {
      html += '<button type="button" data-troca>' + svg('troca') + (amb === 'pj' ? 'Ir para Pessoal' : 'Ir para Empresa') + '</button>';
    }
    html += '<hr><a href="' + encodeURI('Configurações.dc.html') + '"' + (mesmaPagina(pag, 'Configurações.dc.html') ? ' aria-current="page"' : '') + '>' + svg('settings') + 'Configurações</a>';
    html += '<button type="button" class="casa-sair" data-sair>' + svg('sair') + 'Sair</button></div>';
    folhaEl.innerHTML = html;
    var t = folhaEl.querySelector('[data-troca]');
    if (t) t.addEventListener('click', function () { fecharFolha(); trocarAmbiente(amb === 'pj' ? 'pf' : 'pj'); });
    folhaEl.querySelector('[data-sair]').addEventListener('click', function () { fecharFolha(); sair(); });
    folhaEl.classList.add('aberta');
    document.body.style.overflow = 'hidden';
  }
  function fecharFolha() {
    if (!folhaEl || !folhaEl.classList.contains('aberta')) return;
    folhaEl.classList.remove('aberta');
    document.body.style.overflow = '';
  }

  function desenharFab() {
    if (!fabEl) fabEl = document.querySelector('body > .casa-fab');
    if (!fabEl) return;
    var acao = window.__casaAcao || null;
    if (!acao) { fabEl.hidden = true; return; }
    fabEl.hidden = false;
    fabEl.setAttribute('aria-label', acao.rotulo);
    fabEl.innerHTML = svg('plus', 22) + '<span>' + acao.rotulo + '</span>';
  }

  /** A tela diz qual é a ação principal dela ("Novo gasto"); no celular
   *  ela vira o botão flutuante, sempre ao alcance. `null` remove. */
  function acaoPrincipal(o) {
    window.__casaAcao = o && o.aoTocar ? { rotulo: o.rotulo || 'Novo', aoTocar: o.aoTocar } : null;
    desenharFab();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montarBarra);
  else montarBarra();
  window.addEventListener(EVENTO, function () { /* o "Mais" lê as permissões na hora */ });
  // as permissões decidem se a troca de ambiente aparece no "Mais"
  setTimeout(pedirPermissoes, 0);

  NS.MenuButton = MenuButton;
  NS.NavDrawer = NavDrawer;
  NS.SeletorAmbiente = SeletorAmbiente;

  // As telas chamam `CasaNav.irPara(id)` em vez de cada uma guardar a sua
  // cópia do mapa de destinos.
  window.CasaNav = {
    MENUS: MENUS,
    ambiente: ambienteAtual,
    irPara: irPara,
    paginaDe: paginaDe,
    trocar: trocarAmbiente,
    permissoes: function () { return permissoes || {}; },
    acaoPrincipal: acaoPrincipal,
    sair: sair,
  };
})();
