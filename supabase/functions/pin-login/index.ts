// Casa em Ordem — login por PIN
//
// Cada casa tem um PIN de 4 dígitos e uma conta própria. O PIN não é uma
// senha do Supabase: esta função o confere no servidor, descobre de qual
// casa ele é, e devolve a sessão daquela conta. O navegador nunca recebe
// a senha real, e a chave publishable sozinha não abre nada — a RLS filtra
// por casa, então uma casa jamais enxerga os dados da outra.
//
// A senha de cada conta é derivada do service-role key, que só existe aqui
// dentro. Evita guardar mais um segredo e mantém o login determinístico.

import { createClient } from "jsr:@supabase/supabase-js@2";

const URL          = Deno.env.get("SUPABASE_URL")!;
const ANON         = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE      = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Cada casa tem o seu PIN e a sua conta — a tabela `casas` faz o
// de-para. Assim dá para acrescentar uma casa sem publicar nada.

// Depois de MAX_FALHAS erros o IP espera BLOQUEIO_MIN minutos.
// Sem isso um PIN de 4 dígitos cai em 10 mil tentativas.
const MAX_FALHAS  = 8;
const BLOQUEIO_MIN = 15;

const cors = {
  "Access-Control-Allow-Origin": "*",
  // x-region: o site pede para esta função rodar na região do banco
  // (us-west-2). Sem isso ela roda perto do usuário e cada consulta
  // atravessa o continente.
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

/** Comparação de tempo constante: não vaza quantos dígitos bateram. */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

// Cliente administrativo e chave criados uma vez por instância, não a cada
// login: o worker fica aquecido entre requisições e reaproveita os dois.
// O cliente que abre a sessão do usuário continua sendo um por requisição,
// para a sessão de uma família nunca ficar guardada no mesmo objeto que
// atende a seguinte.
const admin = createClient(URL, SERVICE, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const chaveHmac = crypto.subtle.importKey(
  "raw",
  new TextEncoder().encode(SERVICE),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);

/** Senha da conta de uma casa, derivada de um segredo que só o servidor tem. */
async function senhaDaCasa(casaId: string): Promise<string> {
  const assinatura = await crypto.subtle.sign(
    "HMAC",
    await chaveHmac,
    new TextEncoder().encode("casa-em-ordem/conta/" + casaId),
  );
  return btoa(String.fromCharCode(...new Uint8Array(assinatura)));
}

function ipDe(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0].trim() || "desconhecido";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")    return json({ error: "Método não permitido" }, 405);

  const t0 = Date.now();
  const marcas: string[] = [];
  const marca = (nome: string) => marcas.push(nome + "=" + (Date.now() - t0) + "ms");
  const ip = ipDe(req);

  let pin = "";
  let senha = "";
  try {
    const corpo = await req.json();
    pin   = String(corpo?.pin ?? "");
    senha = String(corpo?.senha ?? "");
  } catch {
    return json({ error: "Corpo inválido" }, 400);
  }

  // --- throttle e busca do PIN, em paralelo -------------------------------
  // Eram duas idas ao banco em fila. Quem está bloqueado continua barrado:
  // a resposta da busca é descartada antes de qualquer uso.
  const [{ data: tentativa }, rpc] = await Promise.all([
    admin.from("pin_tentativas").select("falhas, bloqueado_ate").eq("ip", ip).maybeSingle(),
    admin.rpc("acesso_por_pin", { p_pin: pin }),
  ]);
  marca("pin");

  if (tentativa?.bloqueado_ate && new Date(tentativa.bloqueado_ate) > new Date()) {
    const faltam = Math.ceil(
      (new Date(tentativa.bloqueado_ate).getTime() - Date.now()) / 60000,
    );
    return json(
      { error: `Muitas tentativas. Tente novamente em ${faltam} min.` },
      429,
    );
  }

  // --- confere o PIN ------------------------------------------------------
  // Procura o acesso daquele PIN. O banco responde: o PIN virou hash bcrypt
  // e a comparação acontece lá dentro, então nem o hash nem os PINs das
  // outras casas passam por aqui.
  //
  // O caminho antigo (ler a tabela e comparar em memória, em tempo constante)
  // continua como rede de segurança: se a RPC não existir — migração ainda
  // não aplicada, rollback — o login não pode parar de funcionar.
  type Acesso = {
    id: string; nome: string; email: string; senha_hash: string | null;
    bloqueado?: boolean; pode_pf?: boolean; pode_pj?: boolean; pode_admin?: boolean;
  };
  let casa: Acesso | undefined;

  const { data: achados, error: erroRpc } = rpc;
  if (erroRpc) {
    const { data: casas } = await admin.from("casas").select("id, nome, pin, email, senha_hash");
    casa = (casas ?? []).find((c) => iguais(pin, String(c.pin))) as Acesso | undefined;
  } else {
    casa = (achados ?? [])[0] as Acesso | undefined;
  }

  // Acesso bloqueado não abre sessão nova. A sessão que já estiver aberta
  // também não serve de nada: `minha_casa()` devolve nulo para quem está
  // bloqueado, e sem casa a RLS não entrega linha nenhuma.
  if (casa?.bloqueado) {
    return json({ error: "Este acesso está bloqueado. Procure quem administra." }, 403);
  }

  if (!casa) {
    const falhas = (tentativa?.falhas ?? 0) + 1;
    await admin.from("pin_tentativas").upsert({
      ip,
      falhas,
      bloqueado_ate:
        falhas >= MAX_FALHAS
          ? new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString()
          : null,
      atualizado_em: new Date().toISOString(),
    });
    const restam = MAX_FALHAS - falhas;
    return json(
      {
        error:
          restam > 0
            ? `PIN incorreto. ${restam} tentativa(s) restante(s).`
            : `PIN incorreto. Acesso bloqueado por ${BLOQUEIO_MIN} min.`,
      },
      401,
    );
  }

  // --- segunda senha, quando a casa exige -------------------------------
  // O PIN sozinho não abre uma casa que tem senha_hash. O hash não sai do
  // banco: `conferir_senha` compara lá dentro e devolve só true/false.
  if (casa.senha_hash) {
    if (!senha) {
      // Ainda não é erro: é o segundo passo. Não conta como tentativa.
      return json({ precisa_senha: true, casa: casa.nome }, 401);
    }
    const { data: confere } = await admin.rpc("conferir_senha", {
      p_casa: casa.id,
      p_senha: senha,
    });
    if (confere !== true) {
      // Senha errada CONTA no throttle: sem isso a segunda senha seria
      // só um incômodo, não uma tranca.
      const falhas = (tentativa?.falhas ?? 0) + 1;
      await admin.from("pin_tentativas").upsert({
        ip,
        falhas,
        bloqueado_ate:
          falhas >= MAX_FALHAS
            ? new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString()
            : null,
        atualizado_em: new Date().toISOString(),
      });
      const restam = MAX_FALHAS - falhas;
      return json(
        {
          precisa_senha: true,
          casa: casa.nome,
          error:
            restam > 0
              ? `Senha incorreta. ${restam} tentativa(s) restante(s).`
              : `Senha incorreta. Acesso bloqueado por ${BLOQUEIO_MIN} min.`,
        },
        401,
      );
    }
  }

  // --- tudo certo: devolve a sessão da conta daquela casa ----------------
  const senhaDaConta = await senhaDaCasa(casa.id);
  const EMAIL = casa.email;
  const anon = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let { data: sessao, error } = await anon.auth.signInWithPassword({
    email: EMAIL,
    password: senhaDaConta,
  });

  if (error) {
    // Primeiro acesso: a conta ainda não existe.
    const { error: erroCriar } = await admin.auth.admin.createUser({
      email: EMAIL,
      password: senhaDaConta,
      email_confirm: true,
    });

    // Se já existia, a senha derivada mudou (service-role rotacionado):
    // realinha a senha em vez de travar a família fora do app.
    if (erroCriar) {
      const { data: lista } = await admin.auth.admin.listUsers();
      const existente = lista?.users.find((u) => u.email === EMAIL);
      if (!existente) return json({ error: "Falha ao preparar a conta" }, 500);
      await admin.auth.admin.updateUserById(existente.id, { password: senhaDaConta });
    }

    ({ data: sessao, error } = await anon.auth.signInWithPassword({
      email: EMAIL,
      password: senhaDaConta,
    }));
    if (error) return json({ error: "Falha ao autenticar" }, 500);
  }
  marca("sessao");

  // Três gravações independentes, juntas em vez de em fila:
  //  - liga a conta à casa (é por aqui que a RLS sabe quais dados mostrar;
  //    a resposta só sai depois dela, então a sessão já nasce valendo);
  //  - zera as tentativas do IP, só quando havia alguma falha;
  //  - carimba o "último acesso" da listagem administrativa, que não pode
  //    derrubar um login que já deu certo.
  const idDoUsuario = sessao!.user!.id;
  const gravacoes: Promise<unknown>[] = [
    Promise.resolve(admin.from("casa_contas").upsert({ user_id: idDoUsuario, casa_id: casa.id })),
    Promise.resolve(admin.rpc("marcar_acesso", { p_casa: casa.id })).catch(() => null),
  ];
  if ((tentativa?.falhas ?? 0) > 0 || tentativa?.bloqueado_ate) {
    gravacoes.push(Promise.resolve(admin.from("pin_tentativas").upsert({
      ip,
      falhas: 0,
      bloqueado_ate: null,
      atualizado_em: new Date().toISOString(),
    })));
  }
  await Promise.all(gravacoes);
  marca("fim");
  console.log("pin-login tempos: " + marcas.join(" "));

  return json({
    casa: casa.nome,
    access_token:  sessao!.session!.access_token,
    refresh_token: sessao!.session!.refresh_token,
    expires_at:    sessao!.session!.expires_at,
  });
});
