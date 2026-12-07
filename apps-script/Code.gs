/**
 * LULU BANK — API em Google Apps Script
 * ------------------------------------------------------------
 * Cole este arquivo no Apps Script da SUA planilha
 * (Extensões > Apps Script) e siga o LEIA-ME.md.
 *
 * O que ele faz:
 *  - Lê a aba de movimentações e calcula o saldo.
 *  - Entrega saldo + últimas movimentações ao app, só com o PIN certo.
 *  - Guarda o "endereço de notificação" do celular do seu pai.
 *  - Todo dia às 9h confere se está perto do aluguel e manda o push.
 *
 * Formatos de planilha aceitos (detectados sozinhos):
 *  1) "Resumo do Lulu" (o atual): blocos "Resumo Financeiro | Valor | ...",
 *     o 1º bloco são as saídas (pedidos/saques), o bloco com "Observação"
 *     são as entradas guardadas, o bloco "Financeiro" (E:F) também entra,
 *     e o SALDO vem da célula embaixo do rótulo "Saldo".
 *  A) Data | Descrição | Entrada | Saída
 *  B) Data | Descrição | Tipo (Entrada/Saída) | Valor
 *     (ou Valor com sinal: positivo entra, negativo sai)
 */

// ===== Configuração básica =====
// Nome da aba com as movimentações. Deixe '' para usar a primeira aba.
var ABA_MOVIMENTOS = '';
// Aba criada automaticamente para as configurações do app.
var ABA_CONFIG = 'LuluBank';
// Quantas movimentações recentes mostrar no app.
var QTD_MOVIMENTOS = 30;

// =================================================================
// Entrada da API (o app sempre chama via POST com JSON em text/plain)
// =================================================================
function doPost(e) {
  var req = {};
  try { req = JSON.parse(e.postData.contents || '{}'); } catch (err) {}
  return responder_(tratar_(req));
}

// GET serve só para testar no navegador se a API está no ar.
function doGet() {
  return responder_({ ok: true, app: 'Lulu Bank API', hora: new Date().toISOString() });
}

function tratar_(req) {
  var props = PropertiesService.getScriptProperties();
  var pinCerto = String(props.getProperty('PIN') || '');
  if (!pinCerto) return { ok: false, erro: 'PIN ainda não configurado no Apps Script.' };

  // Freio simples contra quem fica chutando PIN: 10 erros em 15 min bloqueiam.
  var cache = CacheService.getScriptCache();
  var erros = Number(cache.get('pin_erros') || 0);
  if (erros >= 10) return { ok: false, erro: 'Muitas tentativas. Espere 15 minutos.' };
  if (String(req.pin || '') !== pinCerto) {
    cache.put('pin_erros', String(erros + 1), 900);
    return { ok: false, erro: 'PIN incorreto.', pinErrado: true };
  }

  switch (req.acao) {
    case 'saldo':
      return resumo_();
    case 'registrarPush':
      return registrarPush_(req.token, req.aparelho);
    case 'testarPush':
      return { ok: true, enviados: enviarPushParaTodos_('Lulu Bank', 'Teste de aviso: está funcionando! 🎉') };
    default:
      return { ok: false, erro: 'Ação desconhecida.' };
  }
}

function responder_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// =================================================================
// Leitura da planilha
// =================================================================
function resumo_() {
  var lido = lerPlanilha_();
  var movs = lido.movs;
  var saldo = lido.saldo;
  var cfg = lerConfig_();
  movs.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
  return {
    ok: true,
    saldo: arred_(saldo),
    atualizadoEm: new Date().toISOString(),
    movimentos: movs.slice(0, QTD_MOVIMENTOS).map(function (m) {
      return { data: m.data, descricao: m.descricao, valor: arred_(m.valor) };
    }),
    config: {
      nome: cfg.nome_pai,
      whatsapp: cfg.whatsapp,
      aluguelDia: Number(cfg.aluguel_dia) || 0,
      aluguelValor: numero_(cfg.aluguel_valor),
      aluguelDiasAntes: Number(cfg.aluguel_dias_antes) || 3,
      aluguelRecebedor: cfg.aluguel_recebedor
    }
  };
}

function lerPlanilha_() {
  var ss = SpreadsheetApp.getActive();
  var aba = ABA_MOVIMENTOS ? ss.getSheetByName(ABA_MOVIMENTOS) : ss.getSheets()[0];
  if (!aba) throw new Error('Aba de movimentações não encontrada: ' + ABA_MOVIMENTOS);
  var dados = aba.getDataRange().getValues();
  var resumo = lerFormatoResumo_(dados);
  if (resumo) return resumo;
  var movs = lerMovimentos_(dados);
  return { movs: movs, saldo: movs.reduce(function (s, m) { return s + m.valor; }, 0) };
}

// ----- Formato atual da planilha do Lulu -----
function lerFormatoResumo_(dados) {
  var tz = Session.getScriptTimeZone();
  var movs = [];
  var saldo = null;
  var achouBloco = false;

  // 1) Saldo: célula logo abaixo do rótulo "Saldo".
  for (var r = 0; r < dados.length - 1 && saldo === null; r++) {
    for (var c = 0; c < dados[r].length; c++) {
      if (normalizar_(dados[r][c]) === 'saldo' && dados[r + 1][c] !== '') { saldo = numero_(dados[r + 1][c]); break; }
    }
  }

  // 2) Blocos "Resumo Financeiro" na coluna A.
  var blocos = 0;
  for (var i = 0; i < dados.length; i++) {
    if (normalizar_(dados[i][0]) !== 'resumo financeiro') continue;
    achouBloco = true;
    var cabC = normalizar_(dados[i][2]);
    // O bloco com "Observação" (ou qualquer bloco depois do primeiro) é de entradas.
    var entrada = /observ/.test(cabC) || blocos > 0;
    blocos++;
    for (var j = i + 1; j < dados.length; j++) {
      var desc = String(dados[j][0] || '').trim();
      var nd = normalizar_(desc);
      if (nd === 'resumo financeiro' || /^total/.test(nd)) break;
      var valor = numero_(dados[j][1]);
      if (!desc || !valor) continue;
      var info = dados[j][2];
      var data = '';
      var ts = 0;
      if (info instanceof Date) {
        data = Utilities.formatDate(info, tz, 'yyyy-MM-dd'); ts = info.getTime();
      } else {
        var m = String(info || '').match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
        if (m) {
          var ano = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
          var d = new Date(ano, Number(m[2]) - 1, Number(m[1]));
          data = Utilities.formatDate(d, tz, 'yyyy-MM-dd'); ts = d.getTime();
        }
        if (!(info instanceof Date) && String(info || '').trim() && entrada) {
          desc += ' (' + String(info).replace(/^\d{1,2}\/\d{1,2}(\/\d{2,4})?\s*-?\s*/, '').trim() + ')';
        }
      }
      movs.push({ ts: ts, data: data, descricao: desc, valor: entrada ? Math.abs(valor) : -Math.abs(valor) });
    }
  }

  // 3) Bloco "Financeiro" (ex.: Carro R$ 10.000) — dinheiro guardado de base.
  for (var a = 0; a < dados.length; a++) {
    for (var b = 0; b < dados[a].length - 1; b++) {
      if (normalizar_(dados[a][b]) !== 'financeiro') continue;
      achouBloco = true;
      for (var k = a + 1; k < dados.length; k++) {
        var rot = String(dados[k][b] || '').trim();
        if (/^total/.test(normalizar_(rot))) break;
        var v = numero_(dados[k][b + 1]);
        if (rot && v) movs.push({ ts: 0, data: '', descricao: rot, valor: Math.abs(v) });
      }
    }
  }

  if (!achouBloco) return null;
  if (saldo === null) saldo = movs.reduce(function (s, m) { return s + m.valor; }, 0);
  return { movs: movs, saldo: saldo };
}

// ----- Formato genérico (Data | Descrição | Entrada/Saída ou Tipo/Valor) -----
function lerMovimentos_(dados) {

  // Procura a linha de cabeçalho nas 10 primeiras linhas.
  var linhaCab = -1, col = {};
  for (var i = 0; i < Math.min(10, dados.length); i++) {
    var c = mapearColunas_(dados[i]);
    if (c.data !== undefined && (c.valor !== undefined || c.entrada !== undefined || c.saida !== undefined)) {
      linhaCab = i; col = c; break;
    }
  }
  if (linhaCab < 0) throw new Error('Não achei o cabeçalho (preciso de "Data" e "Valor" ou "Entrada/Saída").');

  var tz = Session.getScriptTimeZone();
  var out = [];
  for (var r = linhaCab + 1; r < dados.length; r++) {
    var row = dados[r];
    var valor = 0;
    if (col.entrada !== undefined || col.saida !== undefined) {
      var ent = col.entrada !== undefined ? numero_(row[col.entrada]) : 0;
      var sai = col.saida !== undefined ? numero_(row[col.saida]) : 0;
      valor = ent - Math.abs(sai);
    } else {
      valor = numero_(row[col.valor]);
      if (col.tipo !== undefined) {
        var t = normalizar_(row[col.tipo]);
        if (/^(sai|saq|deb|ret|pag|gast)/.test(t)) valor = -Math.abs(valor);
        else if (t) valor = Math.abs(valor);
      }
    }
    if (!valor) continue; // pula linha vazia / total zerado

    var d = row[col.data];
    var desc = col.descricao !== undefined ? String(row[col.descricao] || '').trim() : '';
    if (/^(total|saldo)/.test(normalizar_(desc))) continue; // ignora linhas de total
    var ts = d instanceof Date ? d.getTime() : 0;
    out.push({
      ts: ts || r, // sem data: mantém a ordem da planilha
      data: d instanceof Date ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : String(d || ''),
      descricao: desc || (valor > 0 ? 'Entrada' : 'Saída'),
      valor: valor
    });
  }
  return out;
}

function mapearColunas_(linha) {
  var c = {};
  linha.forEach(function (cel, idx) {
    var h = normalizar_(cel);
    if (!h) return;
    if (c.data === undefined && /^data|^dia$/.test(h)) c.data = idx;
    else if (c.descricao === undefined && /descri|historic|motivo|obs|detalhe/.test(h)) c.descricao = idx;
    else if (c.entrada === undefined && /^entrada|^credito|^deposito|^recebid/.test(h)) c.entrada = idx;
    else if (c.saida === undefined && /^saida|^debito|^saque|^retirad/.test(h)) c.saida = idx;
    else if (c.tipo === undefined && /^tipo|^natureza|^operac/.test(h)) c.tipo = idx;
    else if (c.valor === undefined && /^valor|^quantia|^montante/.test(h)) c.valor = idx;
  });
  return c;
}

// =================================================================
// Aba de configuração (criada sozinha na primeira execução de setup)
// =================================================================
var CONFIG_PADRAO = [
  ['chave', 'valor', 'explicação'],
  ['nome_pai', 'Pai', 'Como o app cumprimenta seu pai'],
  ['whatsapp', '5511999999999', 'SEU número com 55 + DDD, só números (é para onde vão os pedidos)'],
  ['aluguel_dia', '10', 'Dia do mês em que vence o aluguel'],
  ['aluguel_valor', '1200', 'Valor do aluguel'],
  ['aluguel_dias_antes', '3', 'Quantos dias antes começar a avisar'],
  ['aluguel_recebedor', 'Seu Zé', 'Quem recebe o aluguel (aparece na mensagem)']
];

function abaConfig_() {
  var ss = SpreadsheetApp.getActive();
  var aba = ss.getSheetByName(ABA_CONFIG);
  if (!aba) {
    aba = ss.insertSheet(ABA_CONFIG);
    aba.getRange(1, 1, CONFIG_PADRAO.length, 3).setValues(CONFIG_PADRAO);
    aba.getRange(1, 1, 1, 3).setFontWeight('bold');
    aba.getRange(1, 5).setValue('aparelhos (push)').setFontWeight('bold');
    aba.autoResizeColumns(1, 3);
  }
  return aba;
}

function lerConfig_() {
  var aba = abaConfig_();
  var vals = aba.getRange(2, 1, Math.max(aba.getLastRow() - 1, 1), 2).getValues();
  var cfg = {};
  vals.forEach(function (l) { if (l[0]) cfg[String(l[0]).trim()] = l[1]; });
  return cfg;
}

// Os tokens de push ficam nas colunas E:G da aba LuluBank.
function registrarPush_(token, aparelho) {
  if (!token) return { ok: false, erro: 'Token vazio.' };
  var aba = abaConfig_();
  var ult = Math.max(aba.getLastRow(), 1);
  var col = aba.getRange(2, 5, ult, 1).getValues().map(function (l) { return l[0]; });
  var idx = col.indexOf(token);
  if (idx < 0) idx = col.indexOf('');       // primeira linha livre
  var linha = idx >= 0 ? idx + 2 : ult + 1;
  aba.getRange(linha, 5, 1, 3).setValues([[token, aparelho || '', new Date()]]);
  return { ok: true };
}

function tokens_() {
  var aba = abaConfig_();
  var ult = Math.max(aba.getLastRow(), 1);
  return aba.getRange(2, 5, ult, 1).getValues().map(function (l) { return String(l[0]); }).filter(String);
}

// =================================================================
// Aviso do aluguel (rodado todo dia pelo gatilho criado em setup)
// =================================================================
function verificarAluguel() {
  var cfg = lerConfig_();
  var dia = Number(cfg.aluguel_dia);
  if (!dia) return;
  var antes = Number(cfg.aluguel_dias_antes) || 3;
  var hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  var venc = proximoVencimento_(hoje, dia);
  var faltam = Math.round((venc - hoje) / 86400000);
  if (faltam > antes) return;

  var valor = numero_(cfg.aluguel_valor);
  var valorTxt = valor ? ' de ' + moeda_(valor) : '';
  var corpo = faltam === 0
    ? 'O aluguel' + valorTxt + ' vence HOJE. Toque para pagar com o Lulu Bank.'
    : 'O aluguel' + valorTxt + ' vence em ' + faltam + (faltam === 1 ? ' dia' : ' dias') + '. Toque para pagar com o Lulu Bank.';
  enviarPushParaTodos_('🏠 Aluguel chegando', corpo);
}

function proximoVencimento_(hoje, dia) {
  function venc(ano, mes) {
    var ultimo = new Date(ano, mes + 1, 0).getDate();
    return new Date(ano, mes, Math.min(dia, ultimo));
  }
  var v = venc(hoje.getFullYear(), hoje.getMonth());
  if (v < hoje) v = venc(hoje.getFullYear(), hoje.getMonth() + 1);
  return v;
}

// =================================================================
// Envio de push pelo Firebase Cloud Messaging (API HTTP v1)
// =================================================================
function enviarPushParaTodos_(titulo, corpo) {
  var props = PropertiesService.getScriptProperties();
  var sa = props.getProperty('SERVICE_ACCOUNT_JSON');
  var appUrl = props.getProperty('APP_URL') || '';
  if (!sa) throw new Error('Falta SERVICE_ACCOUNT_JSON nas propriedades do script.');
  var conta = JSON.parse(sa);
  var acesso = tokenGoogle_(conta);
  var enviados = 0;

  tokens_().forEach(function (tk) {
    var res = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + conta.project_id + '/messages:send', {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + acesso },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        message: {
          token: tk,
          // Mandamos como "data" para o service worker do app montar a notificação.
          data: { titulo: titulo, corpo: corpo, link: appUrl + '#aluguel' },
          webpush: { headers: { Urgency: 'high', TTL: '86400' } }
        }
      })
    });
    if (res.getResponseCode() === 200) enviados++;
    else if (res.getResponseCode() === 404) removerToken_(tk); // aparelho desinstalou o app
    else Logger.log('Falha push: ' + res.getContentText());
  });
  return enviados;
}

function removerToken_(tk) {
  var aba = abaConfig_();
  var ult = Math.max(aba.getLastRow(), 1);
  var col = aba.getRange(2, 5, ult, 1).getValues();
  for (var i = 0; i < col.length; i++) {
    if (col[i][0] === tk) aba.getRange(i + 2, 5, 1, 3).clearContent();
  }
}

// Gera um token OAuth a partir da conta de serviço do Firebase (JWT assinado).
function tokenGoogle_(conta) {
  var cache = CacheService.getScriptCache();
  var salvo = cache.get('fcm_token');
  if (salvo) return salvo;
  var agora = Math.floor(Date.now() / 1000);
  var b64 = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, ''); };
  var semAssinatura = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: conta.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: agora,
    exp: agora + 3600
  });
  var assinatura = Utilities.base64EncodeWebSafe(
    Utilities.computeRsaSha256Signature(semAssinatura, conta.private_key)
  ).replace(/=+$/, '');
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: semAssinatura + '.' + assinatura
    }
  });
  var tk = JSON.parse(res.getContentText()).access_token;
  cache.put('fcm_token', tk, 3300);
  return tk;
}

// =================================================================
// Rode UMA vez pelo editor: cria a aba LuluBank e o gatilho diário.
// =================================================================
function setup() {
  abaConfig_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'verificarAluguel') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('verificarAluguel').timeBased().everyDays(1).atHour(9).create();
  var r = resumo_();
  Logger.log('Tudo certo! Saldo lido da planilha: ' + moeda_(r.saldo) + ' (' + r.movimentos.length + ' movimentações).');
  r.movimentos.forEach(function (m) { Logger.log((m.data || 'sem data') + '  ' + moeda_(m.valor) + '  ' + m.descricao); });
}

// Rode pelo editor para testar o push sem esperar o dia do aluguel.
function testarPush() {
  Logger.log('Pushes enviados: ' + enviarPushParaTodos_('Lulu Bank', 'Teste de aviso: está funcionando! 🎉'));
}

// =================================================================
// Utilidades
// =================================================================
function numero_(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || v === '') return 0;
  var s = String(v).replace(/[R$\s]/g, '');
  var neg = /^-|^\(.*\)$/.test(s);
  s = s.replace(/[()\-+]/g, '');
  // "1.234,56" → 1234.56 ; "1234.56" → 1234.56
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? 0 : (neg ? -n : n);
}

function normalizar_(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

function arred_(n) { return Math.round(n * 100) / 100; }

function moeda_(n) {
  return 'R$ ' + arred_(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
