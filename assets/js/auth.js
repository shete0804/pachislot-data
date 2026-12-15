// ログイン(メールのリンク)と会員判定。classic.html と同じ Supabase の設定・同じ保存場所なので、
// どちらでログインしても両方でログイン中になる。会員かどうかは DB の paid_check() だけで決める。
const SUPABASE_URL = 'https://batrdqucpbscmtbmkavr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KclTRMvrCrk4dPfDPemYrw_wETpRi2n';

const LIBRARY = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
const STORAGE_KEY = 'sb-batrdqucpbscmtbmkavr-auth-token';
const WAIT_MS = 8000;

let clientRequest;

// ライブラリはログインに関係する人にだけ読み込ませる
export function client() {
  clientRequest ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = LIBRARY;
    script.onload = () => resolve(window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));
    script.onerror = () => {
      clientRequest = null;
      script.remove();
      reject(new Error('supabase-js を読み込めません'));
    };
    document.head.append(script);
  });
  return clientRequest;
}

function mayHaveSession() {
  if (location.hash.includes('access_token=')) return true;
  try { return localStorage.getItem(STORAGE_KEY) != null; } catch { return false; }
}

async function check() {
  const sb = await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { email: '', member: false };
  const { data, error } = await sb.rpc('paid_check');
  if (error) console.error(error);
  return { email: session.user.email, member: data === true };
}

const guest = { email: '', member: false };

// 確認できないときは会員でない表示にする(画面は止めない)
const state = mayHaveSession()
  ? await Promise.race([
    check().catch((error) => { console.error(error); return guest; }),
    new Promise((resolve) => setTimeout(resolve, WAIT_MS, guest)),
  ])
  : guest;

export const { email, member } = state;

// 会員判定をもう一度行う(ログイン直後など)。classic.html の refreshIsPaid と同じ paid_check() を呼ぶ
export async function paid_check() {
  const sb = await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return false;
  const { data, error } = await sb.rpc('paid_check');
  if (error) { console.error(error); return false; }
  return data === true;
}

// 会員かどうかを返す(DB の paid_check() の結果。未ログイン・失敗は false)
export async function isMember() {
  return paid_check();
}

// メールにログイン用リンクを送る(classic.html の sendLoginLink と同じ。戻り先は今のページ)
// 戻り値: { ok: true } または { ok: false, message }
export async function login(address) {
  const mail = (address || '').trim();
  if (!mail) return { ok: false, message: 'メールアドレスを入力してください' };
  try {
    const { error } = await (await client()).auth.signInWithOtp({
      email: mail,
      options: { emailRedirectTo: location.href },
    });
    return error ? { ok: false, message: error.message } : { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, message: error.message };
  }
}

export async function logout() {
  await (await client()).auth.signOut();
}

// 会員として読むときの合言葉(期限が切れていれば supabase-js が取り直す)
export async function accessToken() {
  const { data: { session } } = await (await client()).auth.getSession();
  return session?.access_token;
}
