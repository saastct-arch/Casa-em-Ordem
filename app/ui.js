/* Casa em Ordem — kit visual compartilhado.
 *
 * Script clássico, como todo o resto: o runtime do design avalia a lógica
 * das páginas com `new Function`, onde `import` não existe. Tudo sai em
 * `window.CasaUI`.
 *
 * Regra que vale para o arquivo inteiro: NADA aqui inventa cor, espaço ou
 * tipografia. Tudo sai dos tokens do design system (`--color-*`,
 * `--space-*`, `--fs-*`). O que este arquivo acrescenta são as peças que o
 * design system não tem — indicador, selo de situação, estado vazio,
 * tabela — montadas com os valores que já existem, para o produto continuar
 * parecendo o mesmo produto.
 */
(function () {
  'use strict';

  function R() { return window.React; }
  function h() {
    var React = R();
    return React.createElement.apply(React, arguments);
  }

  // ===================================================== cores de gráfico
  /* As cores de categoria do design system (--cat-casa e companhia) são
   * ótimas nos chips, onde o nome está escrito do lado. Em gráfico elas
   * falham: o azul, o cinza-ardósia e o cinza-quente ficam a ΔE 4–7 um do
   * outro, abaixo do piso de 15 em que mesmo quem enxerga todas as cores
   * ainda distingue um do outro — e muito abaixo do que sobrevive a
   * daltonismo.
   *
   * Esta paleta é a mesma família de matizes, em degraus mais saturados, e
   * passa nos seis testes (faixa de luminosidade, piso de croma, separação
   * sob protanopia/deuteranopia/tritanopia, piso de visão normal e
   * contraste contra o branco do cartão) nas sete posições.
   *
   * A ordem é fixa de propósito: cor segue a entidade, nunca a posição no
   * ranking. Filtrar uma série não pode repintar as que sobraram.
   */
  var CATEGORICA = [
    '#0F8A70', // verde-mar (família do primário)
    '#A67A2C', // ouro (--gold-700)
    '#2F6FBF', // azul
    '#B2452A', // terracota
    '#8E4FB0', // roxo
    '#5E8C3A', // verde-oliva
    '#B8457E', // magenta
  ];

  // Magnitude: um matiz só, claro -> escuro. Nunca arco-íris.
  var SEQUENCIAL = ['#D9EFE9', '#9DD3C5', '#4FAE96', '#17826C', '#0E6E5B', '#084236'];

  // Polaridade: dois polos e um cinza no meio. Nunca um matiz no centro.
  var DIVERGENTE = { negativo: '#B2452A', neutro: '#B4B8BF', positivo: '#0F8A70' };

  // Situação é reservada: nunca vira "série 4". Sempre com rótulo e ícone.
  var SITUACAO = {
    bom:     { cor: 'var(--color-success)', fundo: 'var(--color-success-soft)', icone: 'check' },
    atencao: { cor: 'var(--gold-700)',      fundo: 'var(--color-accent-soft)',  icone: 'clock' },
    grave:   { cor: 'var(--color-alert)',   fundo: 'var(--color-alert-soft)',   icone: 'triangle-alert' },
    neutro:  { cor: 'var(--text-secondary)',fundo: 'var(--surface-sunken)',     icone: 'minus' },
  };

  /** Cor de uma série pela posição. A 8ª cai em "Outros", nunca num matiz
   *  novo: matiz gerado é indistinguível de um que já existe sob daltonismo. */
  function corDaSerie(i) {
    return CATEGORICA[i % CATEGORICA.length];
  }

  // ===================================================== estilos injetados
  var CSS_ID = 'casa-ui-css';
  function garantirCss() {
    if (document.getElementById(CSS_ID)) return;
    var el = document.createElement('style');
    el.id = CSS_ID;
    el.textContent = [
      ':root{',
      CATEGORICA.map(function (c, i) { return '--serie-' + (i + 1) + ':' + c + ';'; }).join(''),
      SEQUENCIAL.map(function (c, i) { return '--seq-' + (i + 1) + ':' + c + ';'; }).join(''),
      '--divergente-neg:' + DIVERGENTE.negativo + ';',
      '--divergente-pos:' + DIVERGENTE.positivo + ';',
      '--eixo:var(--border-default);--grade:var(--cream-200);',
      '}',
      // foco visível em tudo o que recebe teclado, com o anel do próprio DS
      '.casa-foco:focus-visible{outline:none;box-shadow:var(--focus-ring)}',
      '.casa-linha:hover{background:var(--surface-hover)}',
      '@keyframes casa-pulso{0%,100%{opacity:.5}50%{opacity:.85}}',
      '.casa-esqueleto{background:var(--surface-sunken);border-radius:var(--radius-sm);',
      'animation:casa-pulso 1.4s var(--ease-standard) infinite}',
      '@media (prefers-reduced-motion:reduce){.casa-esqueleto{animation:none}}',
      /* Dois gráficos lado a lado: sem isto, o cartão mais baixo deixa um
         vazio do tamanho da diferença. Entre a grade e o cartão o runtime
         insere um invólucro próprio, que é display:block e não aceita
         estilo vindo da página — então a regra chega por CSS. */
      '.casa-par-grafico > *{height:100%}',
      '.casa-par-grafico > * > section{height:100%}',

      /* Linha de lançamento, a mesma em Entradas, Saídas e Faturas. No
         desktop: descrição e detalhes à esquerda, valor e ações à direita.
         No celular as ações descem para uma linha própria — antes elas
         disputavam a largura com o valor, que quebrava em quatro linhas. */
      '.casa-lanc{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;row-gap:8px;',
      'align-items:center;padding:14px 12px;border-radius:12px}',
      '.casa-lanc + .casa-lanc{border-top:1px solid var(--border-default);border-top-left-radius:0;border-top-right-radius:0}',
      '.casa-lanc-corpo{min-width:0;display:flex;flex-direction:column;gap:6px}',
      '.casa-lanc-topo{display:flex;align-items:baseline;justify-content:space-between;gap:12px;min-width:0}',
      '.casa-lanc-desc{min-width:0;font-size:15px;font-weight:600;color:var(--text-primary);',
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.casa-lanc-valor{flex-shrink:0;font-family:var(--font-numeric);font-size:15px;font-weight:700;',
      'color:var(--text-primary);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.casa-lanc-valor.entrada{color:var(--color-success)}',
      '.casa-lanc-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;font-size:12px;color:var(--text-secondary)}',
      '.casa-lanc-meta .ponto::before{content:"·";margin-right:8px;color:var(--text-muted)}',
      '.casa-lanc-obs{font-size:12px;color:var(--text-secondary);font-style:italic}',
      '.casa-lanc-acoes{display:flex;align-items:center;justify-content:flex-end;gap:2px;flex-wrap:wrap}',
      '.casa-lanc-extra{grid-column:1 / -1}',
      /* Tabela de lançamentos (computador): colunas alinhadas em vez de
       * cartões empilhados, com peso no total e acumulado. */
      '.casa-tab{display:flex;flex-direction:column}',
      '.casa-tab-linha{display:grid;grid-template-columns:minmax(0,2.4fr) minmax(0,1.4fr) minmax(96px,.8fr) minmax(0,.9fr) 110px 120px 120px;',
      'align-items:center;column-gap:16px;padding:10px 12px;min-height:48px;font-size:13.5px;color:var(--text-primary)}',
      '.casa-tab-linha + .casa-tab-linha{border-top:1px solid var(--border-default)}',
      '.casa-tab-linha:not(.casa-tab-cab):not(.casa-tab-total):hover{background:var(--surface-hover)}',
      '.casa-tab-cab{min-height:0;padding-top:8px;padding-bottom:8px;font-size:12px;font-weight:600;color:var(--text-muted)}',
      '.casa-tab-total{font-weight:700;background:var(--surface-sunken);border-radius:0 0 8px 8px}',
      '.casa-tab-linha > *{min-width:0}',
      '.casa-tab-linha .dir{text-align:right;justify-self:end}',
      '.casa-tab-desc{display:flex;align-items:center;gap:8px;min-width:0}',
      '.casa-tab-desc .casa-lanc-desc{font-size:14px}',
      '.casa-tab-fraco{color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.casa-tab-valor{font-weight:700;white-space:nowrap}',
      '.casa-tab-pct{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-secondary)}',
      '.casa-tab-trilho{display:inline-block;width:44px;height:6px;border-radius:3px;background:var(--surface-sunken);overflow:hidden}',
      '.casa-tab-acum-mob{flex-basis:100%;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary)}',
      '.casa-tab-acum-mob .ponto::before{margin-right:8px}',
      '@media (max-width:1180px){.casa-tab-linha{grid-template-columns:minmax(0,2.2fr) minmax(0,1.3fr) minmax(90px,.8fr) 96px 110px 110px;column-gap:12px}',
      '.casa-tab-linha > :nth-child(4){display:none}}',
      '@media (max-width:899px){',
      '.casa-lanc{grid-template-columns:minmax(0,1fr);padding:14px 10px 8px}',
      '.casa-lanc-acoes{margin-top:-2px}',
      '}',

      /* Barra de ferramentas das listas: busca, filtros e exportar. */
      '.casa-ferramentas{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
      '.casa-busca{position:relative;flex:1 1 220px;min-width:0}',
      '.casa-busca input{width:100%;box-sizing:border-box;height:var(--control-h-sm);padding:0 12px 0 36px;',
      'border:1px solid var(--border-strong);border-radius:var(--radius-control);background:var(--surface-card);',
      'font-family:var(--font-body);font-size:14px;color:var(--text-primary);outline:none}',
      '.casa-busca input:focus-visible{box-shadow:var(--focus-ring)}',
      '.casa-busca svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--text-muted);pointer-events:none}',
      '.casa-filtro{height:var(--control-h-sm);padding:0 12px;border:1px solid var(--border-strong);',
      'border-radius:var(--radius-control);background:var(--surface-card);font-family:var(--font-body);',
      'font-size:13px;color:var(--text-primary);outline:none;max-width:100%}',
      '.casa-btn-texto{display:inline-flex;align-items:center;gap:6px;height:var(--control-h-sm);padding:0 12px;',
      'border:1px solid var(--border-strong);border-radius:var(--radius-control);background:var(--surface-card);',
      'font-family:var(--font-body);font-size:13px;font-weight:600;color:var(--text-primary);cursor:pointer}',
      '@media (max-width:899px){.casa-filtro{flex:1 1 calc(50% - 4px)}}',

      /* Cabeçalho do dia nas listas */
      '.casa-dia{display:flex;justify-content:space-between;align-items:baseline;gap:8px;',
      'font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--text-secondary)}',
      '.casa-dia b{font-family:var(--font-numeric);letter-spacing:0;text-transform:none;font-weight:600}',

      /* Grade do painel: cartões de alturas diferentes não deixam buraco */
      /* Colunas independentes (painel): cada coluna empilha seus cartões e o
         último estica, então não sobra buraco entre cartões de alturas diferentes. */
      '.casa-colunas{display:grid;gap:18px;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}',
      '.casa-coluna{display:flex;flex-direction:column;gap:18px;min-width:0}',
      '.casa-coluna > :last-child,.casa-coluna > .sc-host-x:last-child > *{flex:1 1 auto}',
      /* Gráfico que ocupa a sobra do cartão esticado: a coluna mais baixa
       * cresce até a outra, e quem absorve a diferença é o gráfico, não um
       * vazio no rodapé. Sem sobra, fica no mínimo legível. */
      '.casa-encher{flex:1 1 auto;display:flex;flex-direction:column;gap:10px;min-height:170px;padding-top:14px;border-top:1px solid var(--border-default)}',
      '.casa-encher > :not(.casa-encher-rot){flex:1 1 auto;display:flex;flex-direction:column;min-height:0}',
      '.casa-encher-rot{font-size:12.5px;font-weight:600;color:var(--text-secondary)}',
      '.casa-encher-nota{font-weight:400;color:var(--text-muted)}',
      '@media (max-width:1023px){.casa-colunas{grid-template-columns:minmax(0,1fr)}}',
      '.casa-grade{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));align-items:start}',
      '.casa-kpis{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))}',
      '.casa-kpi{background:var(--surface-card);border:1px solid var(--border-default);border-radius:var(--radius-card,16px);',
      'padding:16px 18px;display:flex;flex-direction:column;gap:6px;min-width:0;box-shadow:var(--shadow-card)}',
      '.casa-kpi-rot{font-size:13px;font-weight:600;color:var(--text-secondary)}',
      '.casa-kpi-val{font-family:var(--font-numeric);font-size:22px;font-weight:700;color:var(--text-primary);',
      'font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.casa-kpi-dica{font-size:12px;color:var(--text-secondary)}',
      '.casa-kpi.bom .casa-kpi-val{color:var(--emerald-700)}',
      '.casa-kpi.grave .casa-kpi-val{color:var(--color-alert)}',
      '.casa-delta{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600}',
      '.casa-delta.sobe-ruim,.casa-delta.desce-ruim{color:var(--color-alert)}',
      '.casa-delta.sobe-bom,.casa-delta.desce-bom{color:var(--emerald-700)}',
      /* Selo de situação e painel de ação (pagar, informar total) */
      '.casa-selo{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:999px;font-size:11.5px;font-weight:700;white-space:nowrap}',
      '.casa-selo.ok{background:var(--color-primary-soft);color:var(--emerald-800)}',
      '.casa-selo.alerta{background:var(--color-alert-soft);color:var(--color-alert)}',
      '.casa-selo.aviso{background:var(--color-accent-soft);color:var(--gold-700)}',
      '.casa-selo.neutro{background:var(--surface-sunken);color:var(--text-secondary)}',
      '.casa-painel{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:12px;border-radius:12px;background:var(--surface-sunken)}',
      '.casa-campo{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600;color:var(--text-secondary);flex:1 1 150px;min-width:0}',
      '.casa-campo input{height:var(--control-h-sm);box-sizing:border-box;padding:0 12px;border:1px solid var(--border-strong);',
      'border-radius:var(--radius-control);background:var(--surface-card);font-family:var(--font-numeric);font-size:14px;color:var(--text-primary);outline:none;width:100%}',
      '.casa-campo input:focus-visible{box-shadow:var(--focus-ring)}',
      '@media (max-width:899px){.casa-kpis{grid-template-columns:1fr 1fr;gap:10px}',
      '.casa-kpis:not(.par) > :first-child{grid-column:1 / -1}',
      '.casa-kpis.par .casa-kpi-val{font-size:18px!important}',
      '.casa-kpi{padding:12px 14px;gap:4px}.casa-kpi-val{font-size:18px}.casa-kpi-dica{font-size:11.5px}}',
    ].join('');
    document.head.appendChild(el);
  }

  // ===================================================== formatação
  function brl(n, o) {
    o = o || {};
    var v = Number(n || 0);
    var sinal = v < 0 ? '- ' : (o.sempreSinal && v > 0 ? '+ ' : '');
    var corpo = Math.abs(v).toLocaleString('pt-BR', {
      minimumFractionDigits: o.semCentavos ? 0 : 2,
      maximumFractionDigits: o.semCentavos ? 0 : 2,
    });
    return sinal + 'R$ ' + corpo;
  }

  function data(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  var MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun',
                      'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function dataCurta(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    return p[2] + ' ' + MESES_CURTOS[Number(p[1]) - 1];
  }

  // ===================================================== selo de situação
  /* Situação nunca é só cor: vai sempre com ícone e palavra. Quem não
   * distingue verde de vermelho continua lendo a tela. */
  var ROTULOS = {
    // contas
    pendente:  { texto: 'Em aberto',   tom: 'neutro'  },
    parcial:   { texto: 'Pago em parte', tom: 'atencao' },
    pago:      { texto: 'Pago',        tom: 'bom'     },
    cancelado: { texto: 'Cancelado',   tom: 'neutro'  },
    fatura:    { texto: 'Na fatura',   tom: 'neutro'  },
    vencida:   { texto: 'Vencida',     tom: 'grave'   },
    revisar:   { texto: 'Confirmar',   tom: 'atencao' },
    // entradas
    previsto:  { texto: 'Previsto',    tom: 'neutro'  },
    recebido:  { texto: 'Recebido',    tom: 'bom'     },
    // faturas
    aberta:    { texto: 'Aberta',      tom: 'neutro'  },
    a_pagar:   { texto: 'A pagar',     tom: 'atencao' },
    paga:      { texto: 'Paga',        tom: 'bom'     },
    vazia:     { texto: 'Sem valor',   tom: 'neutro'  },
    // serviços da agenda da empresa
    agendado:     { texto: 'Agendado',     tom: 'neutro'  },
    em_andamento: { texto: 'Em andamento', tom: 'atencao' },
    concluido:    { texto: 'Concluído',    tom: 'bom'     },
    atrasado:     { texto: 'Atrasado',     tom: 'grave'   },
  };

  function Selo(props) {
    var chave = props.status || 'pendente';
    var def = ROTULOS[chave] || { texto: chave, tom: 'neutro' };
    var tom = SITUACAO[def.tom] || SITUACAO.neutro;
    var Icon = (window.CasaEmOrdemDesignSystem_c16053 || {}).Icon;
    return h('span', {
      style: {
        display: 'inline-flex', alignItems: 'center', gap: 5,
        height: 24, padding: '0 9px',
        borderRadius: 'var(--radius-pill)',
        background: tom.fundo, color: tom.cor,
        fontSize: 'var(--fs-caption)', fontWeight: 600,
        whiteSpace: 'nowrap', lineHeight: 1,
      },
    },
      Icon ? h(Icon, { key: 'i', name: tom.icone, size: 13, strokeWidth: 2.2 }) : null,
      h('span', { key: 't' }, props.texto || def.texto)
    );
  }

  // ===================================================== indicador
  /* Rótulo em caixa de frase, valor em sans semibold, variação assinada
   * contra um período nomeado. A cor da variação é direção X se subir é
   * bom: despesa que sobe não pode aparecer verde só porque cresceu. */
  function Indicador(props) {
    var Icon = (window.CasaEmOrdemDesignSystem_c16053 || {}).Icon;
    var temVariacao = props.variacao != null && isFinite(props.variacao);
    var subiu = temVariacao && props.variacao > 0;
    var bom = props.subirEhBom === false ? !subiu : subiu;
    var corVar = !temVariacao || props.variacao === 0
      ? 'var(--text-secondary)'
      : (bom ? 'var(--color-success)' : 'var(--color-alert)');

    return h('div', {
      style: {
        display: 'flex', flexDirection: 'column', gap: 6,
        padding: 'var(--space-5)',
        background: 'var(--surface-card)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-card)',
        minWidth: 0,
      },
    },
      h('div', {
        key: 'topo',
        style: { display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)' },
      },
        props.icone && Icon ? h(Icon, { key: 'i', name: props.icone, size: 16 }) : null,
        h('span', {
          key: 'r',
          style: { fontSize: 'var(--fs-small)', fontWeight: 600 },
        }, props.rotulo)
      ),
      h('span', {
        key: 'v',
        className: 'num',
        style: {
          fontSize: props.grande ? 'clamp(24px, 2.2vw, 30px)' : 'var(--fs-money-lg)',
          lineHeight: 1.1, fontWeight: 600,
          color: props.cor || 'var(--text-primary)',
          letterSpacing: '-0.015em',
        },
      }, props.valor),
      props.detalhe || temVariacao
        ? h('div', {
            key: 'd',
            style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
          },
            temVariacao ? h('span', {
              key: 'var',
              className: 'num',
              style: { fontSize: 'var(--fs-small)', fontWeight: 700, color: corVar },
            }, (props.variacao > 0 ? '+' : '') + props.variacao.toFixed(0) + '%') : null,
            props.detalhe ? h('span', {
              key: 'det',
              style: { fontSize: 'var(--fs-small)', color: 'var(--text-secondary)' },
            }, props.detalhe) : null
          )
        : null
    );
  }

  // ===================================================== estados
  function Carregando(props) {
    garantirCss();
    var linhas = props.linhas || 3;
    var itens = [];
    for (var i = 0; i < linhas; i++) {
      itens.push(h('div', {
        key: i,
        className: 'casa-esqueleto',
        style: { height: props.altura || 16, width: (100 - i * 12) + '%' },
      }));
    }
    return h('div', {
      role: 'status', 'aria-live': 'polite', 'aria-busy': 'true',
      style: { display: 'flex', flexDirection: 'column', gap: 10, padding: 'var(--space-2) 0' },
    },
      itens,
      h('span', {
        key: 'sr',
        style: {
          position: 'absolute', width: 1, height: 1, overflow: 'hidden',
          clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap',
        },
      }, props.texto || 'Carregando…')
    );
  }

  /* A faixa de erro diz o que falhou e oferece o caminho de volta. Tela que
   * zera em silêncio quando a rede cai é pior do que tela com erro: a
   * família acha que o dinheiro sumiu. */
  function FaixaErro(props) {
    if (!props.erro) return null;
    var Icon = (window.CasaEmOrdemDesignSystem_c16053 || {}).Icon;
    return h('div', {
      role: 'alert',
      style: {
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '12px 14px',
        borderRadius: 'var(--radius-control)',
        background: 'var(--color-alert-soft)',
        color: 'var(--color-alert)',
        fontSize: 'var(--fs-body)', fontWeight: 600,
      },
    },
      Icon ? h(Icon, { key: 'i', name: 'triangle-alert', size: 18 }) : null,
      h('span', { key: 't', style: { flex: 1, minWidth: 0 } }, props.erro),
      props.onTentar ? h('button', {
        key: 'b', type: 'button', className: 'casa-foco', onClick: props.onTentar,
        style: {
          border: '1px solid currentColor', background: 'transparent', color: 'inherit',
          borderRadius: 'var(--radius-pill)', height: 30, padding: '0 12px',
          cursor: 'pointer', fontFamily: 'var(--font-body)',
          fontSize: 'var(--fs-small)', fontWeight: 700,
        },
      }, 'Tentar de novo') : null
    );
  }

  // ===================================================== gráficos
  /* Especificações fixas, iguais em todo gráfico. O dado é a única coisa
   * com permissão para ser alta:
   *
   *   barra      no máximo 24px, ponta arredondada em 4px e quadrada na
   *              linha de base, crescendo de uma base só
   *   linha      2px, junção e ponta arredondadas
   *   marcador   8px ou mais, com anel de 2px na cor da superfície, para
   *              continuar legível onde cruza a linha
   *   área       o matiz da série a ~10% — um banho, nunca um bloco
   *   grade      fio de 1px, sólida (tracejado vira ruído) e recessiva
   *
   * E duas folgas, feitas de superfície e não de traço: 2px entre marcas
   * que se tocam, e o anel de 2px nos pontos. Contorno em volta da marca
   * seria tinta com peso de dado que não é dado.
   */
  var ALTURA_BARRA = 8;
  var GAP_BARRA = 10;

  function eixoRotulo(texto, props) {
    return h('span', Object.assign({
      style: {
        fontSize: 'var(--fs-caption)', color: 'var(--text-secondary)',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      },
    }, props || {}), texto);
  }

  var botaoDiscreto = {
    marginTop: 12, border: 'none', background: 'transparent',
    color: 'var(--text-secondary)', cursor: 'pointer',
    fontFamily: 'var(--font-body)', fontSize: 'var(--fs-caption)',
    fontWeight: 600, padding: '4px 0', textDecoration: 'underline',
    alignSelf: 'flex-start',
  };

  /* Barras horizontais ordenadas: a forma certa para "onde o dinheiro
   * foi". Horizontais porque os nomes de categoria são longos, e girar o
   * texto é pior do que girar o gráfico.
   *
   * Série única = UMA cor para todas as barras. Escurecer a maior
   * codificaria duas vezes o mesmo dado — o comprimento já diz quem é
   * maior — e queimaria o único canal livre que resta.
   */
  function Barras(props) {
    var React = R();
    var itens = (props.itens || []).filter(function (i) { return Number(i.valor) > 0; });
    var par = React.useState(null);
    var ativo = par[0], setAtivo = par[1];
    var parTab = React.useState(false);
    var tabela = parTab[0], setTabela = parTab[1];
    garantirCss();

    if (!itens.length) return props.vazio || null;

    var maior = itens.reduce(function (m, i) { return Math.max(m, Number(i.valor)); }, 0) || 1;
    var total = itens.reduce(function (t, i) { return t + Number(i.valor); }, 0);
    var cor = props.cor || CATEGORICA[0];
    /* Com `pago` em cada item, a barra se divide: a parte cheia já saiu
       (ou entrou) do caixa, a clara ainda está em aberto. */
    var detalhado = itens.some(function (i) { return i.pago != null; });
    var rotPago = props.rotuloPago || 'Pago';
    var rotAberto = props.rotuloAberto || 'Em aberto';
    var pagoDe = function (i) { return Math.min(Number(i.valor), Math.max(0, Number(i.pago) || 0)); };
    // `preencher` ocupa a altura do cartão: dois gráficos lado a lado ficam
    // com a mesma altura, e o mais baixo deixaria um vazio sem função.
    var raiz = props.preencher
      ? { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }
      : { display: 'flex', flexDirection: 'column' };

    if (tabela) {
      return h('div', { style: raiz },
        h('table', {
          key: 't',
          style: { width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-small)' },
        },
          h('thead', { key: 'h' }, h('tr', null,
            h('th', { style: { textAlign: 'left', padding: '6px 0', color: 'var(--text-secondary)', fontWeight: 600 } }, props.rotuloItem || 'Categoria'),
            h('th', { style: { textAlign: 'right', padding: '6px 0', color: 'var(--text-secondary)', fontWeight: 600 } }, 'Valor'),
            detalhado ? h('th', { style: { textAlign: 'right', padding: '6px 0 6px 8px', color: 'var(--text-secondary)', fontWeight: 600 } }, rotPago) : null,
            detalhado ? h('th', { style: { textAlign: 'right', padding: '6px 0 6px 8px', color: 'var(--text-secondary)', fontWeight: 600 } }, rotAberto) : null,
            h('th', { style: { textAlign: 'right', padding: '6px 0', color: 'var(--text-secondary)', fontWeight: 600 } }, 'Participação')
          )),
          h('tbody', { key: 'b' }, itens.map(function (i, n) {
            return h('tr', { key: n, style: { borderTop: '1px solid var(--border-default)' } },
              h('td', { style: { padding: '6px 0' } }, i.nome),
              h('td', { className: 'num', style: { padding: '6px 0', textAlign: 'right' } }, brl(i.valor)),
              detalhado ? h('td', { className: 'num', style: { padding: '6px 0 6px 8px', textAlign: 'right' } }, brl(pagoDe(i))) : null,
              detalhado ? h('td', { className: 'num', style: { padding: '6px 0 6px 8px', textAlign: 'right' } }, brl(Number(i.valor) - pagoDe(i))) : null,
              h('td', { className: 'num', style: { padding: '6px 0', textAlign: 'right', color: 'var(--text-secondary)' } },
                (total ? (Number(i.valor) / total * 100).toFixed(0) : '0') + '%')
            );
          }))
        ),
        h('button', {
          key: 'v', type: 'button', className: 'casa-foco',
          onClick: function () { setTabela(false); }, style: botaoDiscreto,
        }, 'Ver em barras')
      );
    }

    return h('div', { style: raiz },
      h('div', {
        key: 'g',
        style: props.preencher
          // a barra tem espessura fixa (é especificação): quem cresce para
          // preencher é a folga entre elas
          ? { display: 'flex', flexDirection: 'column', gap: GAP_BARRA,
              flex: 1, justifyContent: 'space-evenly', minHeight: 0 }
          : { display: 'flex', flexDirection: 'column', gap: GAP_BARRA },
      }, itens.map(function (i, n) {
        var v = Number(i.valor);
        var pct = Math.max(2, v / maior * 100);
        var destaque = ativo === n;
        return h('div', {
          key: n,
          onMouseEnter: function () { setAtivo(n); },
          onMouseLeave: function () { setAtivo(null); },
          onFocus: function () { setAtivo(n); },
          onBlur: function () { setAtivo(null); },
          tabIndex: 0,
          className: 'casa-foco',
          style: { display: 'flex', flexDirection: 'column', gap: 4,
                   borderRadius: 'var(--radius-sm)', outline: 'none' },
          title: i.nome + ': ' + brl(v) + (detalhado
            ? ' (' + rotPago.toLowerCase() + ' ' + brl(pagoDe(i)) + ', ' + rotAberto.toLowerCase() + ' ' + brl(v - pagoDe(i)) + ')' : ''),
        },
          h('div', {
            key: 'r',
            style: { display: 'flex', alignItems: 'baseline', gap: 8, justifyContent: 'space-between' },
          },
            eixoRotulo(i.nome, { style: {
              fontSize: 'var(--fs-small)', color: 'var(--text-primary)', fontWeight: 600,
              whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, minWidth: 0,
            } }),
            // valor na ponta: rótulo direto antes de grade
            h('span', {
              className: 'num',
              style: { fontSize: 'var(--fs-small)', fontWeight: 700, color: 'var(--text-primary)' },
            }, brl(v)),
            total ? h('span', {
              className: 'num',
              style: { fontSize: 'var(--fs-caption)', color: 'var(--text-muted)', minWidth: 34, textAlign: 'right' },
            }, (v / total * 100).toFixed(0) + '%') : null
          ),
          h('div', {
            key: 'b',
            style: { height: ALTURA_BARRA, background: 'var(--surface-sunken)',
                     borderRadius: 'var(--radius-sm)', overflow: 'hidden' },
          },
            detalhado
              ? h('div', {
                  style: {
                    width: pct + '%', height: '100%', display: 'flex',
                    opacity: ativo == null || destaque ? 1 : 0.55,
                    borderRadius: 4, overflow: 'hidden',
                    transition: 'opacity var(--dur-fast) var(--ease-standard)',
                  },
                },
                  h('div', { key: 'p', style: { width: (v ? pagoDe(i) / v * 100 : 0) + '%', height: '100%', background: i.cor || cor } }),
                  // em aberto: a mesma cor, clara, para não virar outra série
                  h('div', { key: 'a', style: { flex: 1, height: '100%', background: i.cor || cor, opacity: 0.3 } }))
              : h('div', {
              style: {
                width: pct + '%', height: '100%',
                background: i.cor || cor,
                opacity: ativo == null || destaque ? 1 : 0.55,
                // ponta arredondada, base quadrada
                borderRadius: 4,
                transition: 'opacity var(--dur-fast) var(--ease-standard)',
              },
            })
          ),
          detalhado ? h('span', {
            key: 'd', className: 'num',
            style: { fontSize: 'var(--fs-caption)', color: 'var(--text-muted)' },
          }, rotPago.toLowerCase() + ' ' + brl(pagoDe(i)) + ' · ' + rotAberto.toLowerCase() + ' ' + brl(v - pagoDe(i))) : null
        );
      })),
      h('button', {
        key: 'v', type: 'button', className: 'casa-foco',
        onClick: function () { setTabela(true); }, style: botaoDiscreto,
      }, 'Ver como tabela')
    );
  }

  /* Colunas por período, uma ou duas séries. Com duas, a legenda é
   * obrigatória: cor sozinha nunca é o único canal de identidade. */
  function Colunas(props) {
    var React = R();
    var pontos = props.pontos || [];
    var series = props.series || [{ chave: 'valor', nome: '', cor: CATEGORICA[0] }];
    var par = React.useState(null);
    var ativo = par[0], setAtivo = par[1];
    garantirCss();
    if (!pontos.length) return props.vazio || null;

    var maior = 0;
    pontos.forEach(function (p) {
      series.forEach(function (s) { maior = Math.max(maior, Number(p[s.chave] || 0)); });
    });
    maior = maior || 1;
    // sem altura explícita, cresce até o fim do cartão
    var preencher = !props.altura;
    var altura = props.altura || 150;

    return h('div', {
      style: preencher
        ? { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }
        : { display: 'flex', flexDirection: 'column' },
    },
      series.length > 1 ? h('div', {
        key: 'leg',
        style: { display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap' },
      }, series.map(function (s, i) {
        return h('span', {
          key: i,
          style: { display: 'inline-flex', alignItems: 'center', gap: 6,
                   fontSize: 'var(--fs-caption)', color: 'var(--text-secondary)' },
        },
          h('span', { style: { width: 10, height: 10, borderRadius: 3, background: s.cor, flexShrink: 0 } }),
          s.nome
        );
      })) : null,

      h('div', {
        key: 'g',
        style: preencher
          ? { display: 'flex', alignItems: 'stretch', gap: 10, flex: 1, minHeight: 120 }
          : { display: 'flex', alignItems: 'stretch', gap: 10, height: altura },
        role: 'img',
        'aria-label': props.descricao || 'Gráfico de colunas',
      }, pontos.map(function (p, n) {
        var destaque = ativo === n;
        return h('div', {
          key: n,
          onMouseEnter: function () { setAtivo(n); },
          onMouseLeave: function () { setAtivo(null); },
          style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
                   gap: 4, position: 'relative' },
        },
          destaque ? h('div', {
            key: 'tip',
            style: {
              position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
              marginBottom: 6, zIndex: 2, whiteSpace: 'nowrap',
              background: 'var(--ink-900)', color: '#fff',
              borderRadius: 'var(--radius-sm)', padding: '6px 9px',
              fontSize: 'var(--fs-caption)', boxShadow: 'var(--shadow-raised)',
            },
          },
            h('div', { style: { fontWeight: 700, marginBottom: 2 } }, p.rotulo),
            series.map(function (s, i) {
              return h('div', { key: i, className: 'num' },
                (s.nome ? s.nome + ': ' : '') + brl(p[s.chave]));
            })
          ) : null,

          /* A área de plotagem é `position:relative` e as colunas vivem
           * numa camada absoluta com `inset:0`. Parece rodeio, mas é o que
           * faz a altura percentual das colunas resolver: dentro de um
           * container flexível a altura do pai é indefinida, e `height:60%`
           * de altura indefinida vira zero — foi assim que as colunas
           * sumiram da primeira tentativa de preencher o cartão. */
          h('div', { key: 'area', style: { flex: 1, position: 'relative', minHeight: 40 } },
            h('div', {
              // 2px de folga entre colunas vizinhas: quem separa é a superfície
              style: { position: 'absolute', inset: 0, display: 'flex',
                       alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
            }, series.map(function (s, i) {
              var v = Number(p[s.chave] || 0);
              return h('div', {
                key: i,
                style: {
                  width: '100%', maxWidth: 24,
                  height: Math.max(v > 0 ? 3 : 0, v / maior * 100) + '%',
                  background: s.cor,
                  opacity: ativo == null || destaque ? 1 : 0.5,
                  borderRadius: '4px 4px 2px 2px',
                  transition: 'opacity var(--dur-fast) var(--ease-standard)',
                },
              });
            }))
          ),
          eixoRotulo(p.rotulo, { style: {
            fontSize: 'var(--fs-caption)', color: 'var(--text-secondary)',
            textAlign: 'center', whiteSpace: 'nowrap',
          } })
        );
      }))
    );
  }

  /* Medidor: uma razão contra um limite. O trilho é um degrau mais claro
   * da mesma rampa, para o estado se ler na barra inteira; a cor do
   * preenchimento carrega a gravidade. */
  function Medidor(props) {
    var pct = Math.max(0, Math.min(100, Number(props.pct || 0)));
    var cor = pct >= 100 ? 'var(--color-alert)'
            : pct >= 80 ? 'var(--gold-700)'
            : 'var(--color-primary)';
    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      h('div', {
        key: 't',
        style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
      },
        h('span', { style: { fontSize: 'var(--fs-small)', color: 'var(--text-secondary)' } }, props.rotulo),
        h('span', { className: 'num', style: { fontSize: 'var(--fs-small)', fontWeight: 700, color: cor } },
          pct.toFixed(0) + '%')
      ),
      h('div', {
        key: 'b',
        role: 'meter', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100,
        'aria-label': props.rotulo,
        style: {
          height: 8, borderRadius: 'var(--radius-pill)',
          background: 'var(--color-primary-soft)', overflow: 'hidden',
        },
      },
        h('div', { style: {
          width: pct + '%', height: '100%', background: cor,
          borderRadius: 'var(--radius-pill)',
          transition: 'width var(--dur-base) var(--ease-standard)',
        } })
      ),
      props.legenda ? h('span', {
        key: 'l', style: { fontSize: 'var(--fs-caption)', color: 'var(--text-muted)' },
      }, props.legenda) : null
    );
  }


  // ===================================================== ajudantes de lista
  /** Sem acento e em minúsculas: "Saúde" acha "saude". */
  function normalizar(t) {
    return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  /** Acha o termo em qualquer um dos campos, ou no valor ("120" acha R$ 120,00). */
  function casaBusca(termo, campos) {
    var q = normalizar(termo).trim();
    if (!q) return true;
    var alvo = normalizar((campos || []).join(' '));
    return q.split(/\s+/).every(function (p) { return alvo.indexOf(p) >= 0; });
  }

  function plural(n, um, varios) { return Math.abs(n) === 1 ? um : varios; }

  /** Baixa um CSV que o Excel em português abre certo: separador ";",
   *  vírgula decimal e BOM para os acentos. */
  function baixarCsv(nome, cabecalho, linhas) {
    function cel(v) {
      if (typeof v === 'number') return v.toFixed(2).replace('.', ',');
      var t = String(v == null ? '' : v);
      return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }
    var corpo = [cabecalho].concat(linhas).map(function (l) { return l.map(cel).join(';'); }).join('\r\n');
    var blob = new Blob(['\ufeff' + corpo], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /** Variação percentual com o sinal que importa: gasto subir é ruim. */
  function variacao(atual, anterior) {
    if (!anterior) return null;
    return (atual - anterior) / Math.abs(anterior) * 100;
  }


  var MESES_NOME = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

  /** O período imediatamente anterior, no mesmo formato do PeriodFilter:
   *  mês → mês anterior, ano → ano anterior, intervalo → o mesmo número
   *  de dias logo antes. Devolve também como chamá-lo ("novembro"). */
  function periodoAnterior(p) {
    p = p || {};
    function iso(d) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    if (p.mode === 'ano') {
      var y = (p.year || new Date().getFullYear()) - 1;
      return { periodo: { mode: 'ano', year: y }, nome: String(y) };
    }
    if (p.mode === 'periodo' && p.startDate && p.endDate) {
      var a = new Date(p.startDate + 'T12:00:00'), b = new Date(p.endDate + 'T12:00:00');
      var dias = Math.round((b - a) / 86400000) + 1;
      var fim = new Date(a); fim.setDate(fim.getDate() - 1);
      var ini = new Date(fim); ini.setDate(ini.getDate() - dias + 1);
      return { periodo: { mode: 'periodo', startDate: iso(ini), endDate: iso(fim) }, nome: 'o período anterior' };
    }
    var ano = p.year != null ? p.year : new Date().getFullYear();
    var mes = p.month != null ? p.month : new Date().getMonth();
    var d = new Date(ano, mes - 1, 1);
    return { periodo: { mode: 'mes', month: d.getMonth(), year: d.getFullYear() }, nome: MESES_NOME[d.getMonth()] };
  }

  /** "12% a mais que novembro". Sem base, diz que não há comparação. */
  function textoComparativo(atual, anterior, nome) {
    if (!anterior) return 'sem lançamentos em ' + nome + ' para comparar';
    var pct = (atual - anterior) / Math.abs(anterior) * 100;
    if (Math.abs(pct) < 1) return 'igual a ' + nome;
    return Math.round(Math.abs(pct)) + '% a ' + (pct > 0 ? 'mais' : 'menos') + ' que ' + nome;
  }
  // ================================================ seletor de contato
  /* Fornecedor (nas saídas) ou cliente (nas entradas). Digita, escolhe da
   * lista; se o nome não existe, cadastra ali mesmo, sem sair do
   * lançamento. Opcional: em branco, o lançamento fica sem contato.
   *   tipo: 'fornecedor' | 'cliente'
   *   valor: id escolhido ('' ou null para nenhum)
   *   aoMudar(id, contato)
   */
  function SeletorContato(props) {
    var React = R();
    var tipo = props.tipo === 'cliente' ? 'cliente' : 'fornecedor';
    var pLista = React.useState([]); var lista = pLista[0], setLista = pLista[1];
    var pTexto = React.useState(''); var texto = pTexto[0], setTexto = pTexto[1];
    var pAberto = React.useState(false); var aberto = pAberto[0], setAberto = pAberto[1];
    var pCriando = React.useState(false); var criando = pCriando[0], setCriando = pCriando[1];
    var pErro = React.useState(''); var erro = pErro[0], setErro = pErro[1];
    var pAtivo = React.useState(0); var ativo = pAtivo[0], setAtivo = pAtivo[1];

    React.useEffect(function () {
      var vivo = true;
      function carregar() {
        if (!window.Casa || !window.Casa.contatos) return;
        window.Casa.contatos.listar({ tipo: tipo }).then(function (l) { if (vivo) setLista(l || []); }).catch(function () {});
      }
      carregar();
      var parar = window.Casa && window.Casa.aoMudar ? window.Casa.aoMudar(['contatos'], carregar) : null;
      return function () { vivo = false; if (parar) parar(); };
    }, [tipo]);

    var escolhido = props.valor ? lista.find(function (c) { return c.id === props.valor; }) : null;
    var termo = normalizar(texto.trim());
    var ativos = lista.filter(function (c) { return !c.arquivado; });
    var opcoes = (termo ? ativos.filter(function (c) { return normalizar(c.nome).indexOf(termo) >= 0; }) : ativos).slice(0, 8);
    var exato = termo && ativos.some(function (c) { return normalizar(c.nome) === termo; });
    var podeCriar = !!termo && !exato;
    var total = opcoes.length + (podeCriar ? 1 : 0);
    var nomeTipo = tipo === 'cliente' ? 'cliente' : 'fornecedor';

    function escolher(c) {
      setTexto(''); setAberto(false); setErro('');
      if (props.aoMudar) props.aoMudar(c ? c.id : '', c || null);
    }
    function criar() {
      var nome = texto.trim().replace(/\s+/g, ' ');
      if (!nome || criando) return;
      setCriando(true); setErro('');
      window.Casa.contatos.criar({ tipo: tipo, nome: nome }).then(function (c) {
        setLista(function (l) { return l.concat([c]).sort(function (a, b) { return a.nome.localeCompare(b.nome); }); });
        setCriando(false);
        escolher(c);
      }).catch(function (e) { setCriando(false); setErro(e.message); });
    }
    function aoTeclar(e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setAtivo(Math.min(total - 1, ativo + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo(Math.max(0, ativo - 1)); }
      else if (e.key === 'Enter') {
        if (!aberto || !total) return;
        e.preventDefault();
        if (ativo < opcoes.length) escolher(opcoes[ativo]); else criar();
      } else if (e.key === 'Escape') { setAberto(false); }
    }

    var estiloCampo = {
      width: '100%', boxSizing: 'border-box', height: 'var(--control-h)', padding: '0 14px',
      border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-control)',
      background: 'var(--surface-card)', fontFamily: 'var(--font-body)', fontSize: 15,
      color: 'var(--text-primary)', outline: 'none',
    };
    var rotulo = h('label', { key: 'r', style: { fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' } },
      props.rotulo || (tipo === 'cliente' ? 'Cliente (opcional)' : 'Fornecedor (opcional)'));

    if (escolhido) {
      var pix = escolhido.chave_pix && window.Casa.pix ? window.Casa.pix.analisar(escolhido.chave_pix) : null;
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
        rotulo,
        h('div', { key: 'c', style: Object.assign({}, estiloCampo, { display: 'flex', alignItems: 'center', gap: 10, padding: '0 6px 0 14px' }) },
          h('span', { key: 'n', style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 } }, escolhido.nome),
          pix ? h('span', { key: 'p', style: { fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' } }, 'Pix ' + pix.rotulo) : null,
          h('button', {
            key: 'x', type: 'button', onClick: function () { escolher(null); },
            style: { height: 32, padding: '0 10px', border: 'none', borderRadius: 'var(--radius-control)', background: 'var(--surface-sunken)', color: 'var(--text-secondary)', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
          }, 'Trocar')
        ),
        props.dica ? h('span', { key: 'd', style: { fontSize: 12, color: 'var(--text-secondary)' } }, props.dica) : null
      );
    }

    var itemEstilo = function (i) {
      return {
        display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
        padding: '10px 14px', border: 'none', cursor: 'pointer',
        background: i === ativo ? 'var(--surface-sunken)' : 'transparent',
        fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--text-primary)',
      };
    };
    var menu = aberto && total ? h('div', {
      key: 'm', role: 'listbox',
      style: {
        position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 4, zIndex: 5,
        background: 'var(--surface-card)', border: '1px solid var(--border-strong)',
        borderRadius: 'var(--radius-control)', boxShadow: '0 8px 24px rgba(0,0,0,.12)',
        maxHeight: 280, overflowY: 'auto', padding: '4px 0',
      },
    },
      opcoes.map(function (c, i) {
        return h('button', {
          key: c.id, type: 'button', role: 'option', 'aria-selected': i === ativo,
          onMouseDown: function (e) { e.preventDefault(); escolher(c); },
          onMouseEnter: function () { setAtivo(i); },
          style: itemEstilo(i),
        }, c.nome);
      }),
      podeCriar ? h('button', {
        key: 'novo', type: 'button',
        onMouseDown: function (e) { e.preventDefault(); criar(); },
        onMouseEnter: function () { setAtivo(opcoes.length); },
        style: Object.assign(itemEstilo(opcoes.length), { color: 'var(--color-primary)', fontWeight: 600, borderTop: opcoes.length ? '1px solid var(--border-default)' : 'none' }),
      }, criando ? 'Cadastrando…' : '+ Cadastrar "' + texto.trim() + '" como ' + nomeTipo) : null
    ) : null;

    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      rotulo,
      h('div', { key: 'w', style: { position: 'relative' } },
        h('input', {
          key: 'i', type: 'text', value: texto, autoComplete: 'off', maxLength: 120,
          placeholder: tipo === 'cliente' ? 'Quem pagou? Digite para buscar ou cadastrar' : 'Para quem? Digite para buscar ou cadastrar',
          onChange: function (e) { setTexto(e.target.value); setAberto(true); setAtivo(0); setErro(''); },
          onFocus: function () { setAberto(true); },
          onBlur: function () { setTimeout(function () { setAberto(false); }, 120); },
          onKeyDown: aoTeclar,
          style: estiloCampo,
        }),
        menu
      ),
      erro ? h('span', { key: 'e', style: { fontSize: 12, fontWeight: 600, color: 'var(--color-alert)' } }, erro) : null
    );
  }

  // =================================== a pagar / a receber por contato
  /* O card do Resumo: quanto está em aberto com cada fornecedor (ou cada
   * cliente), o vencido em destaque, e a chave Pix a um toque. Busca os
   * próprios dados — os números vêm da view `contatos_resumo`, com as
   * mesmas regras do total "A pagar" do painel. */
  function ContasPorContato(props) {
    var React = R();
    var tipo = props.tipo === 'cliente' ? 'cliente' : 'fornecedor';
    var limite = Number(props.limite) || 5;
    var p1 = React.useState(null); var lista = p1[0], setLista = p1[1];
    var p2 = React.useState(null); var copiado = p2[0], setCopiado = p2[1];
    garantirCss();

    React.useEffect(function () {
      var vivo = true;
      function carregar() {
        if (!window.Casa || !window.Casa.contatos) return;
        window.Casa.contatos.resumo(tipo).then(function (l) { if (vivo) setLista(l || []); })
          .catch(function () { if (vivo) setLista([]); });
      }
      carregar();
      var parar = window.Casa && window.Casa.aoMudar ? window.Casa.aoMudar(['contatos', 'saidas', 'entradas'], carregar) : null;
      return function () { vivo = false; if (parar) parar(); };
    }, [tipo]);

    function ir(id) { window.location.href = encodeURI('Contatos.dc.html') + '?tipo=' + tipo + (id ? '&id=' + encodeURIComponent(id) : ''); }
    var link = function (texto) {
      return h('button', {
        key: 'lk', type: 'button', onClick: function () { ir(null); },
        style: { alignSelf: 'flex-start', marginTop: 8, border: 'none', background: 'none', padding: 0, color: 'var(--emerald-800)', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font-body)' },
      }, texto);
    };
    var txt = function (t) { return h('span', { key: 't', style: { fontSize: 'var(--fs-small)', color: 'var(--text-secondary)' } }, t); };

    if (lista === null) return h(Carregando, { linhas: 3 });
    // Quem está atrasado vem primeiro; depois, o maior valor.
    var abertos = lista.filter(function (c) { return Number(c.aberto) > 0; }).sort(function (a, b) {
      var va = Number(a.vencido) > 0 ? 1 : 0, vb = Number(b.vencido) > 0 ? 1 : 0;
      return vb - va || Number(b.aberto) - Number(a.aberto);
    });
    var ehCli = tipo === 'cliente';
    if (!lista.length) {
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
        txt(ehCli ? 'Cadastre seus clientes para ver aqui quanto cada um deve.' : 'Cadastre seus fornecedores para ver aqui quanto você deve a cada um.'),
        link(ehCli ? 'Cadastrar clientes' : 'Cadastrar fornecedores'));
    }
    if (!abertos.length) {
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
        txt(ehCli ? 'Nenhum cliente com valor a receber.' : 'Nada em aberto com seus fornecedores.'),
        link('Ver ' + (ehCli ? 'clientes' : 'fornecedores')));
    }
    var total = abertos.reduce(function (t, c) { return t + Number(c.aberto); }, 0);
    var mostrados = abertos.slice(0, limite);
    var resto = abertos.length - mostrados.length;

    function copiar(c, e) {
      e.stopPropagation();
      var chave = window.Casa.pix.analisar(c.chave_pix).normal;
      window.Casa.pix.copiar(chave).then(function (deu) {
        if (!deu) return;
        setCopiado(c.id);
        setTimeout(function () { setCopiado(function (x) { return x === c.id ? null : x; }); }, 2000);
      });
    }

    var agora = new Date();
    var hojeIso = agora.getFullYear() + '-' + String(agora.getMonth() + 1).padStart(2, '0') + '-' + String(agora.getDate()).padStart(2, '0');
    var linhas = mostrados.map(function (c, i) {
      var vencido = Number(c.vencido) || 0;
      var sub = vencido > 0 ? brl(vencido) + ' vencido'
        : (c.proximo_vencimento ? (c.proximo_vencimento === hojeIso ? 'vence hoje' : 'vence ' + dataCurta(c.proximo_vencimento)) : c.qtd_aberto + ' ' + plural(c.qtd_aberto, 'conta', 'contas'));
      if (vencido > 0 && c.qtd_aberto > 1) sub += ' · ' + c.qtd_aberto + ' contas';
      return h('div', {
        key: c.id, role: 'button', tabIndex: 0,
        onClick: function () { ir(c.id); },
        onKeyDown: function (e) { if (e.key === 'Enter') ir(c.id); },
        style: { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: i ? '1px solid var(--border-default)' : 'none', cursor: 'pointer' },
      },
        h('div', { key: 'a', style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
          h('span', { key: 'n', style: { fontWeight: 600, fontSize: 14, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.nome),
          h('span', { key: 's', style: { fontSize: 12, color: vencido > 0 ? 'var(--color-alert)' : 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, sub)
        ),
        c.chave_pix && !ehCli ? h('button', {
          key: 'p', type: 'button', onClick: function (e) { copiar(c, e); },
          style: { height: 28, padding: '0 10px', borderRadius: 'var(--radius-pill)', border: '1px solid ' + (copiado === c.id ? 'var(--color-success)' : 'var(--border-strong)'), background: 'var(--surface-card)', color: copiado === c.id ? 'var(--color-success)' : 'var(--text-primary)', fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 },
        }, copiado === c.id ? 'Copiado!' : 'Copiar Pix') : null,
        h('span', { key: 'v', className: 'num', style: { fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', color: vencido > 0 ? 'var(--color-alert)' : 'var(--text-primary)', minWidth: 88, textAlign: 'right' } }, brl(c.aberto))
      );
    });

    return h('div', { style: { display: 'flex', flexDirection: 'column' } },
      linhas,
      h('div', { key: 'tot', style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 10, marginTop: 2, borderTop: '1px solid var(--border-strong)' } },
        h('span', { key: 'r', style: { fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' } },
          'Total' + (resto > 0 ? ' (mais ' + resto + ' ' + plural(resto, ehCli ? 'cliente' : 'fornecedor', ehCli ? 'clientes' : 'fornecedores') + ')' : '')),
        h('span', { key: 'v', className: 'num', style: { fontWeight: 700, fontSize: 15 } }, brl(total))
      ),
      link(ehCli ? 'Ver todos os clientes' : 'Ver todos os fornecedores')
    );
  }



  // ===================================================== campo de data
  /* Data sempre em DD/MM/AAAA, seja qual for o idioma do aparelho (o campo
   * de data do navegador segue o idioma do sistema e pode mostrar mm/dd).
   * Digita só os números; o botão abre o calendário do aparelho. O valor
   * que sai é ISO (AAAA-MM-DD) ou '' quando fica em branco. */
  function isoParaBR(iso) {
    var p = String(iso || '').split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
  }
  function mascaraData(t) {
    var d = String(t || '').replace(/\D/g, '').slice(0, 8);
    if (d.length > 4) return d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4);
    if (d.length > 2) return d.slice(0, 2) + '/' + d.slice(2);
    return d;
  }
  function brParaIso(t) {
    var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t || '');
    if (!m) return null;
    var dia = +m[1], mes = +m[2], ano = +m[3];
    var dt = new Date(ano, mes - 1, dia);
    if (ano < 2000 || ano > 2100 || dt.getMonth() !== mes - 1 || dt.getDate() !== dia) return null;
    return m[3] + '-' + m[2] + '-' + m[1];
  }

  function CampoData(props) {
    var React = R();
    var Icon = (window.CasaEmOrdemDesignSystem_c16053 || {}).Icon;
    var pT = React.useState(isoParaBR(props.valor)); var texto = pT[0], setTexto = pT[1];
    var refPicker = React.useRef(null);
    // valor mudou por fora (outro serviço aberto, calendário): acompanha
    React.useEffect(function () {
      if (brParaIso(texto) !== (props.valor || null)) setTexto(isoParaBR(props.valor));
    }, [props.valor]);
    var completo = texto.length === 10;
    var invalido = completo && !brParaIso(texto);

    function digitar(e) {
      var t = mascaraData(e.target.value);
      setTexto(t);
      if (!t) { if (props.aoMudar) props.aoMudar(''); return; }
      var iso = brParaIso(t);
      if (iso && props.aoMudar) props.aoMudar(iso);
    }
    function abrirCalendario() {
      var el = refPicker.current;
      if (!el) return;
      try { if (el.showPicker) { el.showPicker(); return; } } catch (er) {}
      el.focus(); el.click();
    }
    return h('div', { style: { position: 'relative', display: 'flex', alignItems: 'center' } },
      h('input', {
        key: 't', id: props.id, type: 'text', inputMode: 'numeric', autoComplete: 'off',
        placeholder: 'DD/MM/AAAA', maxLength: 10, value: texto, onChange: digitar,
        'aria-invalid': invalido ? 'true' : undefined,
        className: props.className || 'sv-in',
        style: Object.assign({ paddingRight: 46 }, invalido ? { borderColor: 'var(--color-alert)' } : {}),
      }),
      h('button', {
        key: 'b', type: 'button', onClick: abrirCalendario, 'aria-label': 'Abrir calendário',
        style: {
          position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)',
          width: 40, height: 40, border: 'none', background: 'transparent', cursor: 'pointer',
          color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        },
      }, Icon ? h(Icon, { name: 'calendar', size: 18 }) : '📅'),
      h('input', {
        key: 'p', ref: refPicker, type: 'date', tabIndex: -1, 'aria-hidden': 'true',
        value: props.valor || '',
        onChange: function (e) { setTexto(isoParaBR(e.target.value)); if (props.aoMudar) props.aoMudar(e.target.value || ''); },
        style: { position: 'absolute', right: 8, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 },
      })
    );
  }


  /** Horário sempre em 24 h (HH:MM): digita "730" e vira 07:30. Sai '' ou "HH:MM". */
  function CampoHora(props) {
    var React = R();
    var pT = React.useState(props.valor ? String(props.valor).slice(0, 5) : ''); var texto = pT[0], setTexto = pT[1];
    React.useEffect(function () {
      var atual = props.valor ? String(props.valor).slice(0, 5) : '';
      if (horaValida(texto) !== atual) setTexto(atual);
    }, [props.valor]);
    function horaValida(t) {
      var m = /^(\d{2}):(\d{2})$/.exec(t || '');
      return m && +m[1] < 24 && +m[2] < 60 ? t : '';
    }
    function mascara(v) {
      var d = String(v || '').replace(/\D/g, '').slice(0, 4);
      return d.length > 2 ? d.slice(0, 2) + ':' + d.slice(2) : d;
    }
    function digitar(e) {
      var t = mascara(e.target.value);
      setTexto(t);
      if (!t) { if (props.aoMudar) props.aoMudar(''); return; }
      var ok = horaValida(t);
      if (ok && props.aoMudar) props.aoMudar(ok);
    }
    // ao sair do campo: "7" vira 07:00, "730" vira 07:30
    function sair() {
      var d = texto.replace(/\D/g, '');
      if (!d || horaValida(texto)) return;
      var t = d.length <= 2 ? d.padStart(2, '0') + ':00' : d.padStart(4, '0').slice(0, 2) + ':' + d.padStart(4, '0').slice(2);
      if (horaValida(t)) { setTexto(t); if (props.aoMudar) props.aoMudar(t); }
    }
    var invalido = texto.length === 5 && !horaValida(texto);
    return h('input', {
      id: props.id, type: 'text', inputMode: 'numeric', autoComplete: 'off', placeholder: 'HH:MM', maxLength: 5,
      value: texto, onChange: digitar, onBlur: sair, 'aria-invalid': invalido ? 'true' : undefined,
      className: props.className || 'sv-in',
      style: invalido ? { borderColor: 'var(--color-alert)' } : undefined,
    });
  }

  // ============================================ serviço e notinha (PJ)
  /* Só aparecem na empresa com a agenda de serviços ligada (por casa). Os
   * dois perguntam sozinhos; a tela só guarda o valor. */
  function useModuloServicos() {
    var React = R();
    var p = React.useState(false);
    React.useEffect(function () {
      var vivo = true;
      if (window.Casa && window.Casa.comprovantes) {
        window.Casa.comprovantes.disponivel().then(function (v) { if (vivo) p[1](!!v); });
      }
      return function () { vivo = false; };
    }, []);
    return p[0];
  }

  var ESTILO_CAMPO_PJ = {
    width: '100%', boxSizing: 'border-box', height: 'var(--control-h)', padding: '0 14px',
    border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-control)',
    background: 'var(--surface-card)', fontFamily: 'var(--font-body)', fontSize: 15,
    color: 'var(--text-primary)', outline: 'none',
  };
  var ESTILO_ROTULO_PJ = { fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' };
  var ESTILO_DICA_PJ = { fontSize: 12, color: 'var(--text-secondary)' };
  function botaoPequeno(estilo) {
    return Object.assign({
      height: 34, padding: '0 12px', border: '1px solid var(--border-strong)', borderRadius: 999,
      background: 'var(--surface-card)', color: 'var(--text-primary)', fontFamily: 'var(--font-body)',
      fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
    }, estilo || {});
  }

  /** "Referente ao serviço": liga a despesa (areia, diesel) ou a receita ao
   *  serviço da agenda. Mostra os de 60 dias antes e depois da data. */
  function SeletorServico(props) {
    var React = R();
    var ligado = useModuloServicos();
    var pLista = React.useState([]); var lista = pLista[0], setLista = pLista[1];
    var dataRef = props.dataRef || '';
    React.useEffect(function () {
      if (!ligado) return;
      var vivo = true;
      window.Casa.servicos.paraVincular(dataRef).then(function (l) {
        if (!vivo) return;
        // o já escolhido continua na lista mesmo fora da janela
        if (props.valor && !l.some(function (x) { return x.id === props.valor; })) {
          window.Casa.servicos.obter(props.valor).then(function (x) { if (vivo && x) setLista([x].concat(l)); }).catch(function () { setLista(l); });
        } else setLista(l);
      });
      return function () { vivo = false; };
    }, [ligado, dataRef.slice(0, 7), props.valor]);
    if (!ligado) return null;
    var rotulo = window.Casa.servicos.rotulo;
    var escolhido = lista.find(function (x) { return x.id === props.valor; });
    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      h('label', { key: 'r', htmlFor: 'campo-servico', style: ESTILO_ROTULO_PJ }, 'Referente ao serviço (opcional)'),
      h('select', {
        key: 's', id: 'campo-servico', className: 'ceo-select', value: props.valor || '',
        onChange: function (e) {
          var id = e.target.value;
          var sv = lista.find(function (x) { return x.id === id; }) || null;
          if (props.aoMudar) props.aoMudar(id, sv);
        },
        style: ESTILO_CAMPO_PJ,
      },
        [h('option', { key: '', value: '' }, 'Nenhum')].concat(lista.map(function (x) {
          return h('option', { key: x.id, value: x.id }, rotulo(x) + (x.status === 'concluido' ? ' (concluído)' : ''));
        }))
      ),
      h('span', { key: 'd', style: ESTILO_DICA_PJ },
        escolhido ? (props.dicaEscolhido || 'Vai aparecer na agenda, no custo e na margem deste serviço.')
          : (props.dica || 'Ex.: a areia comprada para o frete de um cliente.'))
    );
  }

  /** Foto ou PDF do recibo/NF. Envia na hora em que escolhe; o lançamento
   *  guarda só o caminho. Trocar não apaga a anterior antes de salvar. */
  function Notinha(props) {
    var React = R();
    var ligado = useModuloServicos();
    var pEnv = React.useState(false); var enviando = pEnv[0], setEnviando = pEnv[1];
    var pErro = React.useState(''); var erro = pErro[0], setErro = pErro[1];
    var pPrev = React.useState(null); var prev = pPrev[0], setPrev = pPrev[1];
    var refArq = React.useRef(null);
    var caminho = props.valor || '';
    var C = window.Casa && window.Casa.comprovantes;

    React.useEffect(function () {
      if (!ligado || !caminho || C.ehPdf(caminho)) { setPrev(null); return; }
      var vivo = true;
      C.link(caminho).then(function (u) { if (vivo) setPrev(u); }).catch(function () { if (vivo) setPrev(null); });
      return function () { vivo = false; };
    }, [ligado, caminho]);

    if (!ligado) return null;

    function escolher(e) {
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      setEnviando(true); setErro('');
      C.enviar(f).then(function (c) {
        setEnviando(false);
        if (props.aoMudar) props.aoMudar(c);
      }).catch(function (er) { setEnviando(false); setErro(er.message); });
    }
    function abrirSeletor() { if (refArq.current) refArq.current.click(); }
    function ver() { C.abrir(caminho).catch(function (er) { setErro(er.message); }); }

    var input = h('input', {
      key: 'f', ref: refArq, type: 'file', accept: 'image/*,application/pdf',
      onChange: escolher, style: { display: 'none' },
    });
    var corpo;
    if (enviando) {
      corpo = h('span', { key: 'e', style: ESTILO_DICA_PJ }, 'Enviando a notinha…');
    } else if (caminho) {
      corpo = h('div', { key: 'c', style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
        prev ? h('img', {
          key: 'i', src: prev, alt: 'Notinha anexada', onClick: ver,
          style: { width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-default)', cursor: 'pointer' },
        }) : h('span', { key: 'p', style: { fontSize: 13, fontWeight: 600 } }, C.ehPdf(caminho) ? 'PDF anexado' : 'Notinha anexada'),
        h('button', { key: 'v', type: 'button', onClick: ver, style: botaoPequeno() }, 'Ver'),
        h('button', { key: 't', type: 'button', onClick: abrirSeletor, style: botaoPequeno() }, 'Trocar'),
        h('button', {
          key: 'x', type: 'button', onClick: function () { if (props.aoMudar) props.aoMudar(''); },
          style: botaoPequeno({ color: 'var(--color-alert)' }),
        }, 'Tirar')
      );
    } else {
      corpo = h('button', {
        key: 'a', type: 'button', onClick: abrirSeletor,
        style: Object.assign({}, ESTILO_CAMPO_PJ, {
          borderStyle: 'dashed', cursor: 'pointer', textAlign: 'left', color: 'var(--text-secondary)', fontWeight: 600,
        }),
      }, '+ Anexar foto ou PDF da notinha');
    }
    return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
      h('label', { key: 'r', style: ESTILO_ROTULO_PJ }, 'Recibo ou NF (opcional)'),
      input, corpo,
      erro ? h('span', { key: 'er', style: { fontSize: 12, color: 'var(--color-alert)', fontWeight: 600 } }, erro)
        : h('span', { key: 'd', style: ESTILO_DICA_PJ }, 'Tire a foto pelo celular ou escolha um arquivo (até 5 MB).')
    );
  }

  window.CasaUI = {
    ContasPorContato: ContasPorContato,
    SeletorContato: SeletorContato,
    SeletorServico: SeletorServico,
    CampoData: CampoData,
    CampoHora: CampoHora,
    Notinha: Notinha,
    CATEGORICA: CATEGORICA,
    SEQUENCIAL: SEQUENCIAL,
    DIVERGENTE: DIVERGENTE,
    SITUACAO: SITUACAO,
    ROTULOS: ROTULOS,
    corDaSerie: corDaSerie,
    garantirCss: garantirCss,
    brl: brl,
    data: data,
    dataCurta: dataCurta,
    Selo: Selo,
    Indicador: Indicador,
    Barras: Barras,
    Colunas: Colunas,
    Medidor: Medidor,
    Carregando: Carregando,
    FaixaErro: FaixaErro,
    normalizar: normalizar,
    casaBusca: casaBusca,
    plural: plural,
    baixarCsv: baixarCsv,
    variacao: variacao,
    periodoAnterior: periodoAnterior,
    textoComparativo: textoComparativo,
    MESES_NOME: MESES_NOME,
  };
  if (document.head) garantirCss();
  else document.addEventListener('DOMContentLoaded', garantirCss);
})();
