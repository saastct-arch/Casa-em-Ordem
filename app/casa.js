/* Casa em Ordem — camada de dados.
 *
 * Script clássico de propósito: o runtime do design (support.js) avalia a
 * lógica de cada página com `new Function`, onde `import` não existe. Então
 * tudo é exposto em `window.Casa`.
 *
 * As automações moram no banco (triggers e funções). Lançar, editar ou
 * excluir já ajusta sozinho o saldo da dívida ou do cofrinho ligado à
 * categoria — nada disso é recalculado aqui.
 */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://ithttzcieeatkxnppxcf.supabase.co';
  // Chave publishable: pode ficar no cliente. Sozinha não abre nada — a RLS
  // só libera o papel `authenticated`, e a sessão vem do PIN.
  var SUPABASE_KEY = 'sb_publishable_oqO5z6ZxL4jGP3bPEV2v6w_18MPj3yF';

  if (!window.supabase || !window.supabase.createClient) {
    throw new Error('Casa em Ordem: supabase-js não carregou antes de casa.js');
  }

  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storageKey: 'casa-em-ordem-sessao',
      // sessionStorage, não localStorage: fechou a aba, pede o PIN de
      // novo. O guard ainda apaga a chave quando a página é recarregada.
      storage: window.sessionStorage,
    },
  });

  /** Erros do PostgREST viram Error com a mensagem do banco. */
  function ok(res) {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  function num(v) { return Number(v || 0); }

  // ------------------------------------------------------------- auth
  var auth = {
    /**
     * Devolve `true` quando entrou. Se a casa exigir uma segunda senha,
     * devolve { precisaSenha: true, casa, erro } em vez de estourar: não é
     * falha, é o segundo passo. A conferência é toda no servidor — a senha
     * não existe no código do site.
     */
    async entrarComPin(pin, senha) {
      var envio = { pin: String(pin == null ? '' : pin) };
      if (senha) envio.senha = String(senha);
      var resp = await fetch(SUPABASE_URL + '/functions/v1/pin-login', {
        method: 'POST',
        // Roda a função ao lado do banco (Oregon), não perto do usuário:
        // ela faz várias consultas, e cada uma cruzava o continente.
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, 'x-region': 'us-west-2' },
        body: JSON.stringify(envio),
      });
      var corpo = await resp.json().catch(function () { return {}; });
      if (!resp.ok) {
        if (corpo.precisa_senha) {
          return { precisaSenha: true, casa: corpo.casa || '', erro: corpo.error || '' };
        }
        throw new Error(corpo.error || 'Não foi possível entrar.');
      }

      var r = await sb.auth.setSession({
        access_token: corpo.access_token,
        refresh_token: corpo.refresh_token,
      });
      if (r.error) throw new Error('Não foi possível abrir a sessão.');
      return true;
    },

    async sair() {
      await sb.auth.signOut();
      location.replace('index.html');
    },

    async temSessao() {
      var r = await sb.auth.getSession();
      return Boolean(r.data && r.data.session);
    },

    /** Protege uma tela: sem sessão, volta para o login. */
    async exigirSessao() {
      if (await auth.temSessao()) return true;
      location.replace('index.html');
      return false;
    },
  };

  // Sessão caiu no meio do uso (expirou, outro aparelho saiu, refresh
  // falhou): volta ao login na hora, sem esperar a próxima ação.
  sb.auth.onAuthStateChange(function (evento, sessao) {
    if (evento !== 'SIGNED_OUT' && sessao) return;
    if (evento !== 'SIGNED_OUT' && evento !== 'TOKEN_REFRESH_FAILED') return;
    var pagina = location.pathname.split('/').pop();
    if (pagina === 'index.html' || pagina === '' || pagina === '/') return;
    location.replace('index.html');
  });

  /**
   * A casa da sessão atual e o que aquele acesso pode abrir. O PIN do login
   * é que decide qual é — a view devolve id, nome e permissões, nunca o PIN
   * nem a senha.
   *
   * As permissões servem para a tela não *oferecer* o que não abre (o
   * seletor de PJ, o menu de administração). Quem autoriza de verdade é a
   * RLS: esconder botão não é controle de acesso.
   */
  async function casaAtual() {
    var r = await de('minha_casa_info')
      .select('id, nome, somente_leitura, pode_pf, pode_pj, pode_admin, modulo_servicos')
      .maybeSingle();
    if (r.error) throw new Error(r.error.message);
    return r.data || {
      id: null, nome: '', somente_leitura: false,
      pode_pf: true, pode_pj: false, pode_admin: false,
    };
  }

  // ---------------------------------------------------------- período
  /**
   * Converte o payload do PeriodFilter em intervalo de datas.
   * mode: 'mes' (month 0-indexed) | 'ano' | 'periodo'.
   */
  function periodoRange(p) {
    function iso(d) {
      return d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
    }
    if (!p) p = {};
    if (p.mode === 'periodo' && p.startDate && p.endDate) {
      return { de: p.startDate, ate: p.endDate };
    }
    if (p.mode === 'ano') {
      var y = p.year || new Date().getFullYear();
      return { de: y + '-01-01', ate: y + '-12-31' };
    }
    var year = p.year != null ? p.year : new Date().getFullYear();
    var month = p.month != null ? p.month : new Date().getMonth();
    return { de: iso(new Date(year, month, 1)), ate: iso(new Date(year, month + 1, 0)) };
  }

  // -------------------------------------------------------- ambiente
  /* PF (pessoal e familiar) e PJ (empresarial) dividem o mesmo razão: cada
   * linha diz de qual ambiente é. Quem separa de verdade é a RLS no banco —
   * um acesso sem permissão de PJ não lê nem grava linha de PJ, venha a
   * requisição de onde vier. O que este bloco faz é outra coisa: não pedir
   * ao servidor o que a tela não vai mostrar, e carimbar o ambiente certo
   * no que for criado. Para quem tem os dois ambientes, é isto que impede
   * o dinheiro da empresa de aparecer misturado ao de casa.
   *
   * Mora no sessionStorage junto com a sessão: fechou a aba, os dois somem.
   */
  var TEM_AMBIENTE = {
    categorias: 1, entradas: 1, saidas: 1, cartoes: 1, dividas: 1, faturas: 1,
    contas: 1, contas_saldo: 1, transferencias: 1, movimentos_caixa: 1,
    contatos: 1, contatos_resumo: 1,
  };
  var CHAVE_AMBIENTE = 'casa-em-ordem-ambiente';
  var ambienteAtual = 'pf';
  var ouvintesDeAmbiente = [];

  try {
    var guardado = window.sessionStorage.getItem(CHAVE_AMBIENTE);
    if (guardado === 'pf' || guardado === 'pj') ambienteAtual = guardado;
  } catch (e) { /* navegação privada: fica no padrão */ }

  /* O ambiente vai para o <html> para o tema mudar o fundo da empresa
   * (app/tema.css). Feito aqui, antes do React montar, a tela já nasce
   * com a cor certa, sem piscar. */
  function marcarAmbienteNoHtml(a) {
    try { document.documentElement.setAttribute('data-ambiente', a); } catch (e) {}
  }
  marcarAmbienteNoHtml(ambienteAtual);

  var ambiente = {
    atual: function () { return ambienteAtual; },
    ehPJ: function () { return ambienteAtual === 'pj'; },

    /** Troca o ambiente e avisa quem estiver ouvindo. */
    definir: function (novo) {
      if (novo !== 'pf' && novo !== 'pj') {
        throw new Error('Ambiente deve ser "pf" ou "pj".');
      }
      if (novo === ambienteAtual) return ambienteAtual;
      ambienteAtual = novo;
      try { window.sessionStorage.setItem(CHAVE_AMBIENTE, novo); } catch (e) {}
      marcarAmbienteNoHtml(novo);
      ouvintesDeAmbiente.slice().forEach(function (f) {
        try { f(novo); } catch (e) {}
      });
      return novo;
    },

    /** Devolve a função que cancela a inscrição. */
    aoTrocar: function (cb) {
      ouvintesDeAmbiente.push(cb);
      return function () {
        ouvintesDeAmbiente = ouvintesDeAmbiente.filter(function (f) { return f !== cb; });
      };
    },
  };

  function carimbar(nome, dados) {
    if (!TEM_AMBIENTE[nome]) return dados;
    if (Array.isArray(dados)) {
      return dados.map(function (d) { return carimbar(nome, d); });
    }
    return Object.assign({ ambiente: ambienteAtual }, dados);
  }

  /**
   * `sb.from` com o ambiente já embutido. Todo acesso a tabela passa por
   * aqui justamente para não existir consulta que esqueceu o filtro — o
   * esquecimento vazaria o PJ dentro do PF de quem tem os dois.
   */
  function de(nome) {
    var b = sb.from(nome);   // o cru, aqui dentro: `de` chamaria a si mesmo
    if (!TEM_AMBIENTE[nome]) return b;
    return {
      select: function () {
        return b.select.apply(b, arguments).eq('ambiente', ambienteAtual);
      },
      insert: function (dados) { return b.insert(carimbar(nome, dados)); },
      update: function (dados) { return b.update(dados).eq('ambiente', ambienteAtual); },
      delete: function () { return b.delete().eq('ambiente', ambienteAtual); },
    };
  }

  // ----------------------------------------------------- data de hoje
  /* "Vencida" depende de que dia é hoje — e o banco roda em UTC. Depois
   * das 21h de Brasília o "hoje" do servidor já é o amanhã daqui, e uma
   * conta apareceria vencida antes da hora. A função `hoje()` do banco
   * devolve a data no fuso de São Paulo; o navegador pergunta uma vez por
   * carregamento e reusa.
   */
  var hojeCache = null;
  async function hoje() {
    if (hojeCache) return hojeCache;
    var r = await sb.rpc('hoje');
    // Sem rede ainda não é motivo para a tela não abrir: cai no relógio
    // local, que para quem usa o app é o mesmo fuso.
    hojeCache = (r && !r.error && r.data) ? r.data : localIso(new Date());
    return hojeCache;
  }
  function localIso(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  /**
   * Vencida é vencimento no passado com saldo em aberto — nunca um estado
   * guardado, que ficaria mentindo quando o dia virasse. `revisar` fica de
   * fora: é histórico migrado que ninguém confirmou, e alarmar sobre ele
   * seria alarmar sobre palpite do próprio sistema.
   */
  function vencida(lanc, dia) {
    if (!lanc || !lanc.vencimento) return false;
    if (lanc.revisar) return false;
    /* `previsto` é o nome que a entrada usa para o que a saída chama de
       `pendente`: cobrança que ainda não foi recebida. Sem ele aqui,
       "contas a receber vencidas" nunca aparecia atrasada. */
    if (lanc.status !== 'pendente' && lanc.status !== 'previsto'
        && lanc.status !== 'parcial') return false;
    return lanc.vencimento < (dia || hojeCache || localIso(new Date()));
  }

  // ------------------------------------------------------------ CRUD
  function tabela(nome, ordem) {
    ordem = ordem || { coluna: 'created_at', crescente: false };
    return {
      async listar(filtros) {
        var q = de(nome).select('*');
        if (filtros) {
          Object.keys(filtros).forEach(function (col) {
            if (filtros[col] !== undefined && filtros[col] !== null) {
              q = q.eq(col, filtros[col]);
            }
          });
        }
        return ok(await q.order(ordem.coluna, { ascending: ordem.crescente }));
      },
      async criar(dados) {
        return ok(await de(nome).insert(dados).select().single());
      },
      async atualizar(id, dados) {
        return ok(await de(nome).update(dados).eq('id', id).select().single());
      },
      async excluir(id) {
        return ok(await de(nome).delete().eq('id', id).select());
      },
    };
  }

  var membros = tabela('membros', { coluna: 'nome', crescente: true });
  var cartoes = Object.assign(tabela('cartoes', { coluna: 'nome', crescente: true }), {
    /** Lançamentos no crédito deste cartão: eles impedem a exclusão. */
    async contarLancamentos(id) {
      var r = await de('saidas')
        .select('id', { count: 'exact', head: true })
        .eq('cartao_id', id);
      if (r.error) throw new Error(r.error.message);
      return r.count || 0;
    },
  });

  // ------------------------------------------------------ categorias
  var categorias = Object.assign(tabela('categorias', { coluna: 'nome', crescente: true }), {
    /**
     * Chave de estilo do CategoryChip. O design system colore por slug
     * ('casa', 'carro', …), não por id — então o chip recebe isto, e não o
     * uuid. Categoria criada pela família fica sem slug e cai no estilo
     * neutro, igual ao protótipo.
     */
    chipKey: function (cat) {
      if (!cat) return '';
      if (cat.slug) return cat.slug;
      if (cat.divida_id) return 'divida';
      if (cat.cofrinho_id) return 'futuro';
      return '';
    },

    async listarPorTipo(tipo) {
      return ok(await de('categorias').select('*').eq('tipo', tipo).order('nome'));
    },

    /** Quantos lançamentos usam a categoria. Com algum, ela não pode
     *  sumir: o banco poria null e o histórico perderia o nome em silêncio. */
    async contarUso(id) {
      var tabelas = ['saidas', 'entradas'];
      var total = 0;
      for (var i = 0; i < tabelas.length; i++) {
        var r = await de(tabelas[i]).select('id', { count: 'exact', head: true }).eq('categoria_id', id);
        if (r.error) throw new Error(r.error.message);
        total += r.count || 0;
      }
      return total;
    },

    /** Exclui só se ninguém lançou nela. */
    async excluirSeLivre(id) {
      var n = await categorias.contarUso(id);
      if (n > 0) throw new Error('Esta categoria tem ' + n + ' lançamento(s). Renomeie em vez de excluir.');
      return ok(await de('categorias').delete().eq('id', id).select());
    },

    /** Reaproveita a categoria se o nome já existir naquele tipo. */
    async garantir(nome, tipo) {
      var achada = ok(await de('categorias').select('*')
        .eq('nome', nome).eq('tipo', tipo).maybeSingle());
      if (achada) return achada;
      return ok(await de('categorias').insert({ nome: nome, tipo: tipo })
        .select().single());
    },
  });

  /**
   * Exclui dívida ou cofrinho junto com a categoria que o trigger criou.
   * O id da categoria é lido ANTES: depois da exclusão o vínculo vira
   * null e não dá mais para identificá-la. A categoria só some se
   * ninguém lançou nela — havendo histórico, ela fica, senão o lançamento
   * em Saídas perderia o nome.
   */
  async function excluirComCategoria(tabela, coluna, id) {
    var cat = ok(await de('categorias').select('id').eq(coluna, id).maybeSingle());
    var apagado = ok(await de(tabela).delete().eq('id', id).select());
    if (cat) {
      var usos = await de('saidas')
        .select('id', { count: 'exact', head: true })
        .eq('categoria_id', cat.id);
      if (!usos.count) await de('categorias').delete().eq('id', cat.id);
    }
    return apagado;
  }

  // --------------------------------------------------------- dívidas
  var dividas = Object.assign(tabela('dividas', { coluna: 'created_at', crescente: false }), {
    excluir(id) { return excluirComCategoria('dividas', 'divida_id', id); },

    /** Pagamentos de uma dívida = saídas na categoria vinculada a ela. */
    async pagamentos(dividaId) {
      var cat = ok(await de('categorias').select('id')
        .eq('divida_id', dividaId).maybeSingle());
      if (!cat) return [];
      return ok(await de('saidas').select('data, valor')
        .eq('categoria_id', cat.id).order('data', { ascending: false }));
    },
  });

  // ------------------------------------------------------- cofrinhos
  var cofrinhos = Object.assign(tabela('cofrinhos', { coluna: 'created_at', crescente: false }), {
    excluir(id) { return excluirComCategoria('cofrinhos', 'cofrinho_id', id); },

    /** Quantos saques já saíram deste cofrinho (eles impedem a exclusão). */
    async contarResgates(id) {
      var r = await de('entradas')
        .select('id', { count: 'exact', head: true })
        .eq('cofrinho_id', id).eq('tipo', 'resgate');
      if (r.error) throw new Error(r.error.message);
      return r.count || 0;
    },

    /**
     * Saque: tira do cofrinho e registra a entrada "Resgate" de uma vez.
     * O banco recusa se o saldo não cobrir o valor.
     */
    async sacar(cofrinhoId, valor, opts) {
      opts = opts || {};
      return ok(await sb.rpc('sacar_cofrinho', {
        p_cofrinho_id: cofrinhoId,
        p_valor: valor,
        p_data: opts.data || null,
        p_membro_id: opts.membroId || null,
        p_descricao: opts.descricao || null,
      }));
    },

    /** Ajuste manual de saldo (rendimento). Valor assinado. */
    async rendimento(cofrinhoId, valor, data) {
      return ok(await de('cofrinho_rendimentos')
        .insert({ cofrinho_id: cofrinhoId, valor: valor, data: data || undefined })
        .select().single());
    },

    /**
     * Histórico do cofrinho: aportes (saídas na categoria vinculada),
     * saques (entradas de resgate) e rendimentos, em uma linha do tempo.
     */
    async historico(cofrinhoId) {
      var cat = ok(await de('categorias').select('id')
        .eq('cofrinho_id', cofrinhoId).maybeSingle());

      var aportes = cat
        ? ok(await de('saidas').select('data, valor').eq('categoria_id', cat.id))
        : [];
      var saques = ok(await de('entradas').select('data, valor')
        .eq('cofrinho_id', cofrinhoId).eq('tipo', 'resgate'));
      var rends = ok(await de('cofrinho_rendimentos').select('data, valor')
        .eq('cofrinho_id', cofrinhoId));

      var linhas = [];
      aportes.forEach(function (a) {
        linhas.push({ tipo: 'aporte', data: a.data, valor: num(a.valor) });
      });
      saques.forEach(function (s) {
        linhas.push({ tipo: 'saque', data: s.data, valor: num(s.valor) });
      });
      rends.forEach(function (r) {
        var v = num(r.valor);
        linhas.push({ tipo: v >= 0 ? 'rendimento' : 'saque', data: r.data, valor: Math.abs(v) });
      });

      return linhas.sort(function (a, b) { return b.data.localeCompare(a.data); });
    },
  });

  // -------------------------------------------------------- entradas
  // -------------------------------------------------------- carteiras
  // Vales (VR/VA). O saldo não mora em coluna: vem da view `carteiras_saldo`,
  // que soma o extrato. Editar ou apagar um lançamento acerta o saldo sozinho.
  var carteiras = Object.assign(tabela('carteiras', { coluna: 'nome', crescente: true }), {
    async comSaldo() {
      return ok(await de('carteiras_saldo').select('*').order('nome'));
    },
    // Créditos e débitos de uma carteira na mesma lista, do mais novo ao mais velho.
    async extrato(carteiraId) {
      var creditos = ok(await de('entradas')
        .select('id, descricao, valor, data, observacao, membros(nome)')
        .eq('carteira_id', carteiraId));
      var debitos = ok(await de('saidas')
        .select('id, descricao, valor, data, observacao, categorias(nome, slug), membros(nome)')
        .eq('carteira_id', carteiraId));
      var linhas = (creditos || []).map(function (e) {
        return { id: e.id, origem: 'entrada', sinal: 1, descricao: e.descricao,
                 valor: num(e.valor), data: e.data, observacao: e.observacao,
                 categoria: null, membro: e.membros && e.membros.nome };
      }).concat((debitos || []).map(function (s) {
        return { id: s.id, origem: 'saida', sinal: -1, descricao: s.descricao,
                 valor: num(s.valor), data: s.data, observacao: s.observacao,
                 categoria: s.categorias && s.categorias.nome,
                 slug: s.categorias && s.categorias.slug,
                 membro: s.membros && s.membros.nome };
      }));
      linhas.sort(function (a, b) {
        if (a.data === b.data) return a.origem < b.origem ? 1 : -1;
        return a.data < b.data ? 1 : -1;
      });
      return linhas;
    },
  });

  // Baixas: a obrigação é a linha de entradas/saidas, o movimento de caixa
  // é a linha de recebimentos/pagamentos. Tudo por RPC porque as regras
  // (quanto falta, o que pode ser pago) são do servidor.
  /* O serviço a que um lançamento se refere vem junto, para a lista dizer
   * "frete para Século Engenharia". Há duas chaves entre serviços e
   * entradas (a receita do serviço e o vínculo), então o nome da chave vai
   * explícito. Para quem não tem o módulo, a RLS devolve o serviço vazio. */
  var SERVICO_DA_ENTRADA = 'servicos!entradas_servico_id_fkey(id, tipo, descricao, data, entrada_id, contatos:contatos!servicos_contato_id_fkey(nome))';
  var SERVICO_DA_SAIDA = 'servicos!saidas_servico_id_fkey(id, tipo, descricao, data, saida_id, contatos:contatos!servicos_contato_id_fkey(nome))';

  var entradas = Object.assign(tabela('entradas', { coluna: 'data', crescente: false }), {
    /** Sem valor, recebe o que falta. */
    async receber(id, o) {
      o = o || {};
      return ok(await sb.rpc('registrar_recebimento', {
        p_entrada: id,
        p_valor: o.valor == null ? null : o.valor,
        p_data: o.data || null,
        p_forma: o.forma || null,
        p_observacao: o.observacao || null,
      }));
    },
    /** Estornar não apaga: marca, e o histórico continua contando. */
    async estornarRecebimento(id) {
      return ok(await sb.rpc('estornar_recebimento', { p_recebimento: id }));
    },
    async recebimentos(entradaId) {
      return ok(await de('recebimentos').select('*')
        .eq('entrada_id', entradaId).order('data', { ascending: false }));
    },
    async doPeriodo(p) {
      var r = periodoRange(p);
      return ok(await de('entradas')
        .select('*, categorias(nome, slug), membros(nome), cofrinhos(nome), carteiras(nome), contatos(nome), ' + SERVICO_DA_ENTRADA)
        .gte('data', r.de).lte('data', r.ate)
        .order('data', { ascending: false }));
    },
  });

  // ---------------------------------------------------------- saídas
  var saidas = Object.assign(tabela('saidas', { coluna: 'data', crescente: false }), {
    /** Sem valor, paga o que falta — que é o caminho de quase sempre. */
    async pagar(id, o) {
      o = o || {};
      return ok(await sb.rpc('registrar_pagamento', {
        p_saida: id,
        p_valor: o.valor == null ? null : o.valor,
        p_data: o.data || null,
        p_forma: o.forma || null,
        p_observacao: o.observacao || null,
      }));
    },
    async estornarPagamento(id) {
      return ok(await sb.rpc('estornar_pagamento', { p_pagamento: id }));
    },
    async pagamentos(saidaId) {
      return ok(await de('pagamentos').select('*')
        .eq('saida_id', saidaId).order('data', { ascending: false }));
    },
    /** Para a obrigação que deixou de existir. Não apaga o registro. */
    async cancelar(id, cancelado) {
      return ok(await sb.rpc('cancelar_saida', {
        p_saida: id, p_cancelado: cancelado !== false,
      }));
    },
    /**
     * Histórico migrado que o sistema não quis adivinhar: a família diz se
     * aquele boleto antigo foi pago. Sim vira baixa na data do vencimento;
     * não só tira a marca e deixa a conta em aberto.
     */
    async confirmarRevisao(id, foiPago) {
      return ok(await sb.rpc('confirmar_revisao', {
        p_saida: id, p_foi_pago: !!foiPago,
      }));
    },
    /**
     * Boletos de um intervalo de vencimento. Consulta a tabela `saidas`, e é
     * daqui que Resumo e Faturas a chamam — estava em `faturas` por engano, e
     * `Casa.saidas.boletos` indefinido derrubava o carregamento das duas telas.
     */
    /* Os parâmetros não se chamam `de`/`ate` de propósito: `de` é a função
       que embute o ambiente na consulta, e um parâmetro com esse nome a
       sombreava — `de('saidas')` virava "a string não é função" e a tela
       inteira morria. */
    async boletos(desde, ate) {
      var q = de('saidas')
        .select('*, categorias(nome, slug), membros(nome)')
        .eq('forma_pagamento', 'boleto');
      if (desde) q = q.gte('vencimento', desde);
      if (ate) q = q.lte('vencimento', ate);
      return ok(await q.order('vencimento'));
    },

    async doPeriodo(p) {
      var r = periodoRange(p);
      return ok(await de('saidas')
        .select('*, categorias(nome, slug, divida_id, cofrinho_id), membros(nome), cartoes(nome), carteiras(nome), contatos(nome), ' + SERVICO_DA_SAIDA)
        .gte('data', r.de).lte('data', r.ate)
        .order('data', { ascending: false }));
    },

    /**
     * Parcelamento, de cartão ou de boleto. No cartão as parcelas seguem o
     * ciclo de fechamento; no boleto é carnê, com um vencimento por mês a
     * partir da data informada. Devolve o id do grupo.
     */
    async criarParcelado(o) {
      var grupo = ok(await sb.rpc('criar_parcelado', {
        p_descricao: o.descricao,
        p_valor_total: o.valorTotal,
        p_num_parcelas: o.numParcelas,
        p_forma: o.forma,
        p_cartao_id: o.cartaoId || null,
        p_vencimento: o.vencimento || null,
        p_data_compra: o.dataCompra,
        p_categoria_id: o.categoriaId || null,
        p_membro_id: o.membroId || null,
        p_observacao: o.observacao || null,
        // a RPC é SECURITY DEFINER, então a RLS não vale lá dentro: ela
        // confere a permissão de PJ por conta própria com este ambiente
        p_ambiente: ambienteAtual,
      }));
      // Fornecedor e nº da nota vão num update à parte, pela RLS normal: a
      // RPC é anterior a esses campos e não precisa saber deles. Num carnê,
      // todas as parcelas são da mesma nota.
      var extra = {};
      if (o.contatoId) extra.contato_id = o.contatoId;
      if (o.documento) extra.documento = o.documento;
      if (o.servicoId) extra.servico_id = o.servicoId;
      if (o.comprovante) extra.comprovante = o.comprovante;
      if (grupo && Object.keys(extra).length) {
        ok(await de('saidas').update(extra).eq('parcela_grupo', grupo));
      }
      return grupo;
    },

    /** escopo: 'atual' só esta parcela, 'futuras' esta e as seguintes. */
    async editarParcelas(grupo, parcelaNum, escopo, campos) {
      campos = campos || {};
      var extra = {};
      if (campos.contatoId !== undefined) extra.contato_id = campos.contatoId || null;
      if (campos.documento !== undefined) extra.documento = campos.documento || null;
      if (campos.servicoId !== undefined) extra.servico_id = campos.servicoId || null;
      if (campos.comprovante !== undefined) extra.comprovante = campos.comprovante || null;
      if (Object.keys(extra).length) {
        var q = de('saidas').update(extra).eq('parcela_grupo', grupo);
        q = escopo === 'atual' ? q.eq('parcela_num', parcelaNum) : q.gte('parcela_num', parcelaNum);
        ok(await q);
      }
      return ok(await sb.rpc('editar_parcelas', {
        p_grupo: grupo,
        p_parcela_num: parcelaNum,
        p_escopo: escopo,
        p_valor: campos.valor == null ? null : campos.valor,
        p_descricao: campos.descricao == null ? null : campos.descricao,
        p_categoria_id: campos.categoriaId || null,
        p_membro_id: campos.membroId || null,
      }));
    },

    /**
     * Exclui parcelas com o mesmo escopo do editar. Filtro direto: as
     * triggers de saldo desfazem o efeito de cada linha removida.
     */
    async excluirParcelas(grupo, parcelaNum, escopo) {
      if (escopo !== 'atual' && escopo !== 'futuras') {
        throw new Error('Escopo deve ser "atual" ou "futuras"');
      }
      var q = de('saidas').delete().eq('parcela_grupo', grupo);
      q = escopo === 'atual'
        ? q.eq('parcela_num', parcelaNum)
        : q.gte('parcela_num', parcelaNum);
      return ok(await q.select()).length;
    },
  });

  // --------------------------------------------------------- faturas
  /* Três coisas distintas, e confundi-las é o erro clássico: a COMPRA é a
   * despesa, a FATURA é a conta que as reúne, e o PAGAMENTO da fatura é a
   * saída de caixa. Pagar a fatura não cria despesa nenhuma — se criasse,
   * a mesma compra apareceria duas vezes no mês.
   */
  var faturas = {
    /**
     * Paga a fatura do ciclo. Sem valor, paga o que falta. Não cria saída:
     * as compras já são a despesa.
     */
    async pagar(cartaoId, competencia, o) {
      o = o || {};
      return ok(await sb.rpc('pagar_fatura', {
        p_cartao: cartaoId,
        p_competencia: competencia,
        p_valor: o.valor == null ? null : o.valor,
        p_data: o.data || null,
        p_forma: o.forma || null,
        p_observacao: o.observacao || null,
      }));
    },

    /**
     * Total que veio do banco, para quem não quer digitar compra por
     * compra. Passa a mandar sobre a soma das compras: se elas forem
     * lançadas depois, viram o detalhamento desse total, e a diferença
     * aparece como "não detalhado". É o que impede a duplicação.
     * Mandar `null` devolve o comando para as compras lançadas.
     */
    async informarTotal(cartaoId, competencia, valor, observacao) {
      return ok(await sb.rpc('informar_total_fatura', {
        p_cartao: cartaoId,
        p_competencia: competencia,
        p_valor: valor == null ? null : valor,
        p_observacao: observacao || null,
      }));
    },

    /** Histórico de pagamentos de uma fatura, estornos inclusive. */
    async pagamentos(faturaId) {
      if (!faturaId) return [];
      return ok(await de('pagamentos').select('*')
        .eq('fatura_id', faturaId).order('data', { ascending: false }));
    },

    async estornarPagamento(id) {
      return ok(await sb.rpc('estornar_pagamento', { p_pagamento: id }));
    },
    /** Uma linha por cartão/ciclo, com à vista e parcelas separados. */
    async listar(cartaoId) {
      var q = de('faturas').select('*');
      if (cartaoId) q = q.eq('cartao_id', cartaoId);
      return ok(await q.order('fechamento', { ascending: false }));
    },

    /** Os lançamentos que compõem uma fatura. */
    async lancamentos(cartaoId, fechamento) {
      return ok(await de('saidas')
        .select('*, categorias(nome, slug), membros(nome)')
        .eq('cartao_id', cartaoId).eq('competencia', fechamento)
        .order('data'));
    },

    /** Parcelas que ainda vão cair em faturas futuras deste cartão. */
    async comprometidoFuturo(cartaoId, depoisDe) {
      return ok(await de('saidas')
        .select('valor, competencia, parcela_num, parcela_total')
        .eq('cartao_id', cartaoId)
        .not('parcela_grupo', 'is', null)
        .gt('competencia', depoisDe)
        .order('competencia'));
    },
  };

  /**
   * Quanto de uma saída já saiu do caixa. Compra no cartão nunca tem
   * pagamento próprio (quem é paga é a fatura), então ela conta como paga
   * na mesma proporção em que a fatura do ciclo dela foi paga.
   * `listaFaturas` é o resultado de faturas.listar().
   */
  var _mapasFatura = new WeakMap();
  function pagoDaSaida(linha, listaFaturas) {
    var valor = Number(linha.valor) || 0;
    if (linha.status === 'fatura' && linha.cartao_id) {
      if (!listaFaturas || !listaFaturas.length) return 0;
      var mapa = _mapasFatura.get(listaFaturas);
      if (!mapa) {
        mapa = {};
        listaFaturas.forEach(function (f) { mapa[f.cartao_id + '|' + f.fechamento] = f; });
        _mapasFatura.set(listaFaturas, mapa);
      }
      var f = mapa[linha.cartao_id + '|' + linha.competencia];
      if (!f) return 0;
      var pago = Number(f.valor_pago) || 0, saldo = Number(f.saldo) || 0;
      if (pago <= 0) return 0;
      return valor * Math.min(1, pago / (pago + Math.max(0, saldo)));
    }
    return Math.min(valor, Math.max(0, Number(linha.valor_pago) || 0));
  }

  // ---------------------------------------- agenda de serviços (empresa)
  /* Frete e locação de máquina. Agendar já cria a receita a receber (o
   * banco faz, no trigger); os custos são saídas com servico_id. Módulo
   * ligado por casa: casaAtual().modulo_servicos. */
  // Cliente e fornecedor são contatos: o nome da chave diz qual é qual.
  var SEL_SERVICO = '*, contatos:contatos!servicos_contato_id_fkey(nome, chave_pix), ' +
    'fornecedor:contatos!servicos_fornecedor_id_fkey(nome, chave_pix), ' +
    'despesa:saidas!servicos_saida_id_fkey(id, valor, valor_pago, saldo, status, vencimento, data_pagamento, cancelado), ' +
    'receita:entradas!servicos_entrada_id_fkey(id, valor, valor_recebido, saldo, status, vencimento, data_recebimento, cancelado)';

  var TIPOS_SERVICO = {
    frete:      { rotulo: 'Frete' },
    transporte: { rotulo: 'Frete' },
    maquina: { rotulo: 'Máquina' },
    outro:   { rotulo: 'Serviço' },
  };
  /** "Frete para Século Engenharia · 12/12" — como os lançamentos citam o serviço. */
  function rotuloServico(sv) {
    if (!sv) return '';
    var t = (TIPOS_SERVICO[sv.tipo] || TIPOS_SERVICO.outro).rotulo;
    var quem = sv.contatos && sv.contatos.nome;
    var d = String(sv.data || '').split('-');
    var quando = d.length === 3 ? d[2] + '/' + d[1] : '';
    return (quem ? t + ' para ' + quem : t + ' – ' + (sv.descricao || '')) + (quando ? ' · ' + quando : '');
  }

  function erroDeServico(r) {
    if (r.error) {
      var m = r.error.message || '';
      if (/row-level security/i.test(m)) throw new Error('A agenda de serviços não está liberada para esta empresa.');
      throw new Error(m);
    }
    return r.data;
  }

  /** Materiais do frete (areia, brita…): a lista da empresa, que cresce
   *  conforme ela cadastra. */
  var materiais = {
    async listar() {
      return erroDeServico(await sb.from('materiais').select('id, nome').eq('ativo', true).order('nome'));
    },
    async criar(nome) {
      var n = String(nome || '').trim().replace(/\s+/g, ' ');
      if (!n) throw new Error('Informe o nome do material.');
      var r = await sb.from('materiais').insert({ nome: n.charAt(0).toUpperCase() + n.slice(1) }).select('id, nome').single();
      if (r.error && /duplicate|unique/i.test(r.error.message)) throw new Error('Esse material já está cadastrado.');
      return erroDeServico(r);
    },
  };

  var servicos = {
    materiais: materiais,
    TIPOS: TIPOS_SERVICO,
    rotulo: rotuloServico,
    async listar(desde, ate) {
      var q = sb.from('servicos').select(SEL_SERVICO);
      if (desde) q = q.gte('data', desde);
      if (ate) q = q.lte('data', ate);
      return erroDeServico(await q.order('data').order('hora_inicio', { ascending: true, nullsFirst: true }));
    },
    async obter(id) {
      return erroDeServico(await sb.from('servicos').select(SEL_SERVICO).eq('id', id).maybeSingle());
    },
    /* O retorno do insert sai antes do trigger que cria a receita gravar a
       ligação; por isso relê. */
    async criar(dados) {
      var novo = erroDeServico(await sb.from('servicos').insert(dados).select('id').single());
      return servicos.obter(novo.id);
    },
    async atualizar(id, dados) {
      return erroDeServico(await sb.from('servicos').update(dados).eq('id', id).select(SEL_SERVICO).single());
    },
    async excluir(id) {
      return erroDeServico(await sb.from('servicos').delete().eq('id', id).select('id'));
    },
    /** Saídas ligadas a estes serviços: os custos de cada um. */
    async custos(ids) {
      if (!ids || !ids.length) return [];
      return ok(await de('saidas')
        .select('id, servico_id, descricao, valor, valor_pago, status, data, vencimento, forma_pagamento, cartao_id, competencia, cancelado, comprovante, documento, contatos(nome), categorias(nome)')
        .in('servico_id', ids).order('data'));
    },
    /** Para o campo "Referente ao serviço" de Entradas e Saídas. */
    async paraVincular(dataRef) {
      var base = dataRef ? new Date(dataRef + 'T12:00:00') : new Date();
      var de0 = localIso(new Date(base.getFullYear(), base.getMonth(), base.getDate() - 60));
      var ate = localIso(new Date(base.getFullYear(), base.getMonth(), base.getDate() + 60));
      var r = await sb.from('servicos').select('id, tipo, descricao, data, status, contatos:contatos!servicos_contato_id_fkey(nome)')
        .gte('data', de0).lte('data', ate).neq('status', 'cancelado').order('data', { ascending: false });
      return r.error ? [] : (r.data || []);
    },
  };

  // ------------------------------------------- notinha (recibo ou NF)
  /* Foto ou PDF num bucket privado. O caminho é <casa>/<ambiente>/<arquivo>
   * e a RLS do storage confere os dois. Foto vai comprimida (o celular tira
   * 4 MB; a notinha lida bem a 1600 px). Ver é por link assinado que expira. */
  var BUCKET = 'comprovantes';
  var LIMITE_COMPROVANTE = 5 * 1024 * 1024;

  function reduzirImagem(arquivo) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) return resolve(arquivo);
      var url = URL.createObjectURL(arquivo);
      var img = new Image();
      img.onload = function () {
        var max = 1600, w = img.naturalWidth, h = img.naturalHeight;
        var k = Math.min(1, max / Math.max(w, h));
        if (k === 1 && arquivo.size < 900 * 1024) { URL.revokeObjectURL(url); return resolve(arquivo); }
        var cv = document.createElement('canvas');
        cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        var cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
        cx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { resolve(b && b.size < arquivo.size ? b : arquivo); }, 'image/jpeg', 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(arquivo); };
      img.src = url;
    });
  }

  var comprovantes = {
    /** A empresa tem o recurso? (por ora, junto com a agenda de serviços) */
    async disponivel() {
      if (ambienteAtual !== 'pj') return false;
      try { var c = await casaAtual(); return !!(c.pode_pj && c.modulo_servicos); }
      catch (e) { return false; }
    },
    async enviar(arquivo) {
      if (!arquivo) throw new Error('Escolha uma foto ou PDF.');
      var tipoOk = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(arquivo.type || '');
      if (!tipoOk) throw new Error('Use foto (JPG, PNG) ou PDF.');
      var corpo = await reduzirImagem(arquivo);
      if (corpo.size > LIMITE_COMPROVANTE) throw new Error('Arquivo grande demais (máximo 5 MB).');
      var casa = await casaAtual();
      if (!casa.id) throw new Error('Sessão sem casa.');
      var tipo = corpo.type || arquivo.type;
      var ext = tipo === 'application/pdf' ? 'pdf' : tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp'
        : /heic|heif/.test(tipo) ? 'heic' : 'jpg';
      var id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2);
      var caminho = casa.id + '/' + ambienteAtual + '/' + id + '.' + ext;
      var r = await sb.storage.from(BUCKET).upload(caminho, corpo, { contentType: tipo, upsert: false });
      if (r.error) throw new Error('Não consegui enviar a notinha: ' + r.error.message);
      return caminho;
    },
    async link(caminho) {
      if (!caminho) return null;
      var r = await sb.storage.from(BUCKET).createSignedUrl(caminho, 600);
      if (r.error) throw new Error('Não consegui abrir a notinha: ' + r.error.message);
      return r.data && r.data.signedUrl;
    },
    /** Abre numa aba nova. A aba é aberta antes do pedido para o navegador
     *  não bloquear como janela não solicitada. */
    async abrir(caminho) {
      var aba = window.open('', '_blank');
      try {
        var url = await comprovantes.link(caminho);
        if (aba) aba.location.href = url; else window.location.href = url;
      } catch (e) { if (aba) aba.close(); throw e; }
    },
    async remover(caminho) {
      if (!caminho) return;
      await sb.storage.from(BUCKET).remove([caminho]);
    },
    ehPdf: function (caminho) { return /\.pdf$/i.test(caminho || ''); },
  };

  // ------------------------------------------------ retirada e aporte
  /* O dinheiro que atravessa a fronteira entre a empresa e a pessoa.
   *
   * Não é transferência: transferência entre contas da mesma pessoa não é
   * receita nem despesa, porque o dinheiro só mudou de lugar. Aqui ele
   * passa entre DUAS ENTIDADES — sai do caixa da empresa (despesa dela) e
   * vira renda da pessoa. Por isso são mesmo uma saída e uma entrada, uma
   * em cada ambiente, ligadas por um vínculo.
   *
   * Basta lançar um lado: o banco cria o outro. Vale para qualquer caminho
   * de escrita, então não existe o caso de alguém lançar metade.
   *
   * "Retirada" é o guarda-chuva, e a natureza diz qual é — pró-labore é só
   * um tipo de retirada, e chamar distribuição de lucros de pró-labore
   * rotularia errado algo com consequência fiscal.
   */
  var vinculos = {
    NATUREZAS: [
      { valor: 'pro_labore', rotulo: 'Pró-labore' },
      { valor: 'lucros',     rotulo: 'Distribuição de lucros' },
      { valor: 'reembolso',  rotulo: 'Reembolso de despesa' },
      { valor: 'outra',      rotulo: 'Outra' },
    ],

    /**
     * Empresa paga o sócio. Entra como saída no PJ — e o ambiente aqui é
     * do conceito, não da tela em que a pessoa está, por isso não passa
     * pelo carimbo automático.
     */
    async retirada(o) {
      return ok(await sb.from('saidas').insert({
        ambiente: 'pj',
        vinculo_tipo: 'retirada',
        natureza: o.natureza || 'pro_labore',
        descricao: o.descricao || 'Retirada',
        valor: o.valor,
        data: o.data || undefined,
        forma_pagamento: o.forma || 'pix',
        membro_id: o.membroId || null,
        observacao: o.observacao || null,
      }).select().single());
    },

    /** Sócio põe dinheiro na empresa. Entra como saída no PF. */
    async aporte(o) {
      return ok(await sb.from('saidas').insert({
        ambiente: 'pf',
        vinculo_tipo: 'aporte',
        descricao: o.descricao || 'Aporte na empresa',
        valor: o.valor,
        data: o.data || undefined,
        forma_pagamento: o.forma || 'pix',
        membro_id: o.membroId || null,
        observacao: o.observacao || null,
      }).select().single());
    },

    /** Retiradas e aportes do período, os dois lados de uma vez só. */
    async listar(p) {
      var q = sb.from('vinculos_pf_pj').select('*');
      if (p) {
        var r = periodoRange(p);
        q = q.gte('data', r.de).lte('data', r.ate);
      }
      return ok(await q.order('data', { ascending: false }));
    },

    /**
     * Desfaz os dois lados de uma vez. Excluir só uma das pontas também
     * leva a outra — o banco não deixa meia retirada existir.
     */
    async excluir(id) {
      return ok(await sb.from('vinculos_pf_pj').delete().eq('id', id).select());
    },
  };

  // ------------------------------------------------------- caixa
  /* Dois números que respondem perguntas diferentes, e misturá-los é o
   * erro que faz o app prometer dinheiro que não existe:
   *
   *   saldo em caixa  — o que existe hoje. Dinheiro que de fato entrou
   *                     menos o que de fato saiu, sobre o saldo inicial
   *                     das contas. Não mexe com previsão.
   *   saldo projetado — o caixa mais o que falta receber, menos o que
   *                     falta pagar (contas e faturas em aberto).
   *
   * Transferência entre contas move dinheiro de lugar: muda o saldo de
   * cada conta e não entra como receita nem despesa.
   */
  var contas = Object.assign(tabela('contas', { coluna: 'nome', crescente: true }), {
    /** Com o saldo de hoje já calculado. */
    async comSaldo() {
      return ok(await de('contas_saldo').select('*').order('nome'));
    },

    /** O extrato: tudo o que mexeu em dinheiro, da conta ou de todas. */
    async extrato(o) {
      o = o || {};
      var q = de('movimentos_caixa').select('*');
      if (o.contaId) q = q.eq('conta_id', o.contaId);
      if (o.de) q = q.gte('data', o.de);
      if (o.ate) q = q.lte('data', o.ate);
      return ok(await q.order('data', { ascending: false }));
    },

    async transferir(o) {
      return ok(await sb.rpc('transferir', {
        p_origem: o.origem,
        p_destino: o.destino,
        p_valor: o.valor,
        p_data: o.data || null,
        p_observacao: o.observacao || null,
      }));
    },

    async transferencias(o) {
      o = o || {};
      var q = de('transferencias').select('*');
      if (o.de) q = q.gte('data', o.de);
      if (o.ate) q = q.lte('data', o.ate);
      return ok(await q.order('data', { ascending: false }));
    },
  });

  // ------------------------------------------- fornecedores e clientes
  /* Fornecedor é para quem se paga (saídas); cliente, de quem se recebe
   * (entradas). O banco confere que o contato ligado ao lançamento é da
   * mesma casa, do mesmo ambiente e do tipo certo, e recusa apagar quem
   * tem lançamento: some da lista arquivando.
   */
  function tabelaDoTipo(tipo) { return tipo === 'cliente' ? 'entradas' : 'saidas'; }
  function escaparLike(t) { return String(t).replace(/[\\%_]/g, function (c) { return '\\' + c; }); }

  function erroDeContato(r) {
    if (r.error && r.error.code === '23505') throw new Error('Já existe um cadastro com esse nome.');
    if (r.error && r.error.code === '23503') throw new Error('Tem lançamentos ligados a este cadastro: arquive em vez de excluir.');
    return ok(r);
  }

  var contatos = Object.assign(tabela('contatos', { coluna: 'nome', crescente: true }), {
    async criar(dados) {
      return erroDeContato(await de('contatos').insert(dados).select().single());
    },
    async atualizar(id, dados) {
      return erroDeContato(await de('contatos').update(dados).eq('id', id).select().single());
    },
    async excluir(id) {
      return erroDeContato(await de('contatos').delete().eq('id', id).select());
    },
    /** Com o que está em aberto com cada um (mesmas regras do "A pagar"). */
    async resumo(tipo, o) {
      o = o || {};
      var q = de('contatos_resumo').select('*').eq('tipo', tipo);
      if (!o.comArquivados) q = q.eq('arquivado', false);
      return ok(await q.order('aberto', { ascending: false }).order('nome'));
    },

    async arquivar(id, arquivado) {
      return ok(await de('contatos').update({ arquivado: arquivado !== false })
        .eq('id', id).select().single());
    },

    /** Quantos lançamentos tem: com algum, só dá para arquivar. */
    async contarLancamentos(id, tipo) {
      var r = await de(tabelaDoTipo(tipo))
        .select('id', { count: 'exact', head: true }).eq('contato_id', id);
      if (r.error) throw new Error(r.error.message);
      return r.count || 0;
    },

    /** Categoria do último lançamento com esse contato — a sugestão do formulário. */
    async ultimaCategoria(id, tipo) {
      var r = await de(tabelaDoTipo(tipo)).select('categoria_id')
        .eq('contato_id', id).not('categoria_id', 'is', null)
        .order('data', { ascending: false }).limit(1);
      if (r.error) return null;
      return (r.data && r.data[0] && r.data[0].categoria_id) || null;
    },

    /** Tudo o que houve com o contato, do mais novo ao mais antigo. */
    async extrato(id, tipo) {
      return ok(await de(tabelaDoTipo(tipo))
        .select('*, categorias(nome, slug)')
        .eq('contato_id', id)
        .order('data', { ascending: false }));
    },

    /**
     * Lançamentos antigos, ainda sem contato, cuja descrição contém o nome.
     * Só sugere: quem liga é a pessoa, marcando um a um.
     */
    async sugerirVinculos(id, tipo, nome) {
      var termo = String(nome || '').trim();
      if (termo.length < 3) return [];
      var buscar = async function (t) {
        return ok(await de(tabelaDoTipo(tipo))
          .select('id, descricao, valor, data, status')
          .is('contato_id', null)
          .ilike('descricao', '%' + escaparLike(t) + '%')
          .order('data', { ascending: false })
          .limit(60));
      };
      var achados = await buscar(termo);
      // "Energia Sul" cadastrado, "Energia" nos lançamentos: sem nada pelo
      // nome inteiro, tenta a primeira palavra — se não for genérica.
      var primeira = termo.split(/\s+/)[0];
      var GENERICAS = /^(cliente|fornecedor|loja|empresa|casa|escola|clinica|clínica|banco|posto|mercado|super|farmacia|farmácia|dona|seu|tia|tio|dr|dra)$/i;
      if (!achados.length && primeira !== termo && primeira.length >= 4 && !GENERICAS.test(primeira)) {
        achados = await buscar(primeira);
      }
      return achados;
    },

    async vincular(ids, id, tipo) {
      if (!ids || !ids.length) return [];
      return ok(await de(tabelaDoTipo(tipo)).update({ contato_id: id })
        .in('id', ids).is('contato_id', null).select('id'));
    },

    /**
     * Quanto foi para cada fornecedor (ou veio de cada cliente) no período,
     * pela data de competência do lançamento. Cancelados ficam de fora.
     */
    async ranking(tipo, p) {
      var r = periodoRange(p);
      var linhas = ok(await de(tabelaDoTipo(tipo))
        .select('valor, contato_id, cancelado, contatos(nome)')
        .gte('data', r.de).lte('data', r.ate));
      var mapa = {}, total = 0;
      (linhas || []).forEach(function (l) {
        if (l.cancelado) return;
        var v = Number(l.valor || 0);
        total += v;
        var chave = l.contato_id || '';
        if (!mapa[chave]) mapa[chave] = { contatoId: l.contato_id, nome: l.contatos ? l.contatos.nome : null, total: 0, qtd: 0 };
        mapa[chave].total += v;
        mapa[chave].qtd += 1;
      });
      var lista = Object.keys(mapa).map(function (k) { return mapa[k]; })
        .sort(function (a, b) { return b.total - a.total; });
      return { total: total, lista: lista };
    },
  });

  /* Chave Pix: descobre o tipo e diz se o formato está certo. Não consulta
   * banco nenhum — só evita copiar um número com um dígito trocado. */
  function digitosCpfOk(d) {
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (var t = 9; t < 11; t++) {
      var soma = 0;
      for (var i = 0; i < t; i++) soma += Number(d[i]) * (t + 1 - i);
      if (((soma * 10) % 11) % 10 !== Number(d[t])) return false;
    }
    return true;
  }
  function digitosCnpjOk(d) {
    if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
    var pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    for (var t = 12; t < 14; t++) {
      var soma = 0;
      for (var i = 0; i < t; i++) soma += Number(d[i]) * pesos[i + 13 - t];
      var dv = soma % 11 < 2 ? 0 : 11 - (soma % 11);
      if (dv !== Number(d[t])) return false;
    }
    return true;
  }
  var pix = {
    /** { tipo, rotulo, valida, normal, aviso } — `normal` é o que se copia. */
    analisar: function (bruta) {
      var c = String(bruta || '').trim();
      if (!c) return { tipo: '', rotulo: '', valida: true, normal: '', aviso: '' };
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) {
        return { tipo: 'email', rotulo: 'E-mail', valida: true, normal: c.toLowerCase(), aviso: '' };
      }
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) {
        return { tipo: 'aleatoria', rotulo: 'Chave aleatória', valida: true, normal: c.toLowerCase(), aviso: '' };
      }
      var d = c.replace(/\D/g, '');
      var soNumeros = /^[\d\s.\-\/()+]+$/.test(c);
      if (soNumeros && d.length === 14) {
        var cnpj = digitosCnpjOk(d);
        return { tipo: 'cnpj', rotulo: 'CNPJ', valida: cnpj, normal: d, aviso: cnpj ? '' : 'Os dígitos do CNPJ não conferem.' };
      }
      if (soNumeros && d.length === 11) {
        if (digitosCpfOk(d) && !/^\+/.test(c)) {
          return { tipo: 'cpf', rotulo: 'CPF', valida: true, normal: d, aviso: '' };
        }
        // 11 dígitos que não fecham como CPF: celular com DDD.
        if (/^\d{2}9\d{8}$/.test(d)) {
          return { tipo: 'telefone', rotulo: 'Telefone', valida: true, normal: '+55' + d, aviso: '' };
        }
        return { tipo: 'cpf', rotulo: 'CPF', valida: false, normal: d, aviso: 'Os dígitos do CPF não conferem.' };
      }
      if (soNumeros && (d.length === 13 && d.indexOf('55') === 0)) {
        return { tipo: 'telefone', rotulo: 'Telefone', valida: true, normal: '+' + d, aviso: '' };
      }
      if (soNumeros && d.length === 10) {
        return { tipo: 'telefone', rotulo: 'Telefone', valida: true, normal: '+55' + d, aviso: '' };
      }
      return { tipo: 'desconhecida', rotulo: 'Chave', valida: false, normal: c,
               aviso: 'Não parece CPF, CNPJ, e-mail, telefone nem chave aleatória.' };
    },

    async copiar(texto) {
      try {
        await navigator.clipboard.writeText(texto);
        return true;
      } catch (e) {
        // Sem permissão de área de transferência (iOS antigo, http): o
        // jeito velho ainda funciona dentro do toque do usuário.
        try {
          var ta = document.createElement('textarea');
          ta.value = texto; ta.setAttribute('readonly', '');
          ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          var deu = document.execCommand('copy');
          document.body.removeChild(ta);
          return deu;
        } catch (e2) { return false; }
      }
    },
  };

  /**
   * Os números do painel, calculados no banco para a tela não inventar a
   * própria conta e divergir do relatório.
   */
  async function caixaResumo() {
    var r = await sb.rpc('caixa_resumo', { p_ambiente: ambienteAtual });
    if (r.error) throw new Error(r.error.message);
    var linha = Array.isArray(r.data) ? r.data[0] : r.data;
    return linha || {
      qtd_contas: 0, saldo_contas: 0, movimentado: 0, sem_conta: 0, saldo_caixa: 0,
      a_receber: 0, a_pagar: 0, vencido: 0, faturas_abertas: 0, a_revisar: 0,
      saldo_projetado: 0,
    };
  }

  // ------------------------------------------------- administração
  /* Governo dos acessos, só para quem tem `pode_admin`. Tudo passa por RPC:
   * a tabela `casas` não é escrita por ninguém logado, nem pelo
   * administrador. Assim as regras — não ficar sem administrador, não se
   * bloquear sozinho, PIN que nunca volta a ser legível — moram no
   * servidor, e não numa tela que dá para contornar.
   *
   * Cada acesso é uma casa com dados próprios: criar o PIN da família
   * Ribeiro cria a casa dela, vazia, que mais ninguém enxerga.
   */
  var acessos = {
    /** Nome, permissões, estado e quantos lançamentos tem. Nunca o PIN. */
    async listar() {
      return ok(await sb.rpc('admin_acessos'));
    },

    /** Devolve o id do acesso novo. O PIN não volta: some depois daqui. */
    async criar(o) {
      return ok(await sb.rpc('admin_criar_acesso', {
        p_nome: o.nome,
        p_pin: String(o.pin == null ? '' : o.pin),
        p_pode_pf: o.podePF !== false,
        p_pode_pj: !!o.podePJ,
      }));
    },

    async definirPermissoes(id, o) {
      return ok(await sb.rpc('admin_definir_permissoes', {
        p_casa: id,
        p_pode_pf: o.podePF,
        p_pode_pj: o.podePJ,
        p_pode_admin: o.podeAdmin == null ? null : !!o.podeAdmin,
      }));
    },

    /** Bloquear não apaga nada: tira o acesso na hora e guarda o histórico. */
    async definirBloqueio(id, bloqueado) {
      return ok(await sb.rpc('admin_definir_bloqueio', {
        p_casa: id, p_bloqueado: !!bloqueado,
      }));
    },

    /**
     * Só sai acesso sem histórico — cadastro errado, recém-criado. Com
     * lançamentos a função recusa e diz quantos são; o caminho ali é
     * bloquear.
     */
    async excluir(id) {
      return ok(await sb.rpc('admin_excluir_acesso', { p_casa: id }));
    },
  };

  // -------------------------------------------------------- realtime
  /**
   * Avisa quando alguém da família mexe nos dados, para a tela atualizar
   * sem recarregar. Devolve a função que cancela a inscrição.
   */
  function aoMudar(tabelas, callback) {
    var lista = Array.isArray(tabelas) ? tabelas : [tabelas];
    var canal = null;
    var cancelado = false;

    // O Realtime confere a RLS com o token do assinante. As telas chamam isto
    // no componentDidMount, antes de o supabase-js terminar de restaurar a
    // sessão do sessionStorage — e um canal que entra sem token é avaliado
    // como anônimo, que não enxerga linha nenhuma. Por isso espera a sessão.
    sb.auth.getSession().then(function () {
      if (cancelado) return;
      canal = sb.channel('casa-' + lista.join('-') + '-' + Math.random().toString(36).slice(2));
      lista.forEach(function (t) {
        canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, callback);
      });
      canal.subscribe();
    });

    return function () {
      cancelado = true;
      if (canal) sb.removeChannel(canal);
    };
  }

  window.Casa = {
    sb: sb,
    auth: auth,
    casaAtual: casaAtual,
    ambiente: ambiente,
    hoje: hoje,
    vencida: vencida,
    periodoRange: periodoRange,
    membros: membros,
    categorias: categorias,
    dividas: dividas,
    cofrinhos: cofrinhos,
    cartoes: cartoes,
    carteiras: carteiras,
    entradas: entradas,
    saidas: saidas,
    faturas: faturas,
    pagoDaSaida: pagoDaSaida,
    contas: contas,
    caixaResumo: caixaResumo,
    vinculos: vinculos,
    contatos: contatos,
    servicos: servicos,
    comprovantes: comprovantes,
    pix: pix,
    acessos: acessos,
    aoMudar: aoMudar,
  };
})();
