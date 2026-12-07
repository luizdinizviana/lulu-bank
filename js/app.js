/* Lulu Bank — lógica do app */
(function () {
  'use strict';

  var CFG = self.LULU_CONFIG || {};
  var DEMO = !CFG.API_URL;
  var VERSAO = 'v1.1';
  var LS = { pin: 'lulu_pin', dados: 'lulu_dados', olho: 'lulu_olho', aluguel: 'lulu_aluguel_pedido', push: 'lulu_push_ok' };

  var $ = function (id) { return document.getElementById(id); };
  var estado = { dados: null, pinDigitado: '', valorCentavos: 0 };

  // ---------- Formatação ----------
  function moeda(n) {
    return (n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function dataCurta(iso) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(iso || '')) return iso || '';
    var p = iso.slice(0, 10).split('-');
    var meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    return Number(p[2]) + ' de ' + meses[Number(p[1]) - 1] + (p[0] != new Date().getFullYear() ? ' de ' + p[0] : '');
  }
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 3500);
  }

  // ---------- API ----------
  function api(acao, extra) {
    var corpo = Object.assign({ acao: acao, pin: localStorage.getItem(LS.pin) || estado.pinTentativa }, extra || {});
    if (DEMO) return demoApi(corpo);
    // text/plain evita o "preflight" de CORS que o Apps Script não responde.
    return fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
      .then(function (r) { return r.json(); });
  }

  function demoApi(corpo) {
    return new Promise(function (ok) {
      setTimeout(function () {
        if (corpo.pin !== '1234') return ok({ ok: false, erro: 'PIN incorreto.', pinErrado: true });
        if (corpo.acao !== 'saldo') return ok({ ok: true });
        var hoje = new Date();
        var d = function (n) { var x = new Date(hoje); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
        var diaAluguel = new Date(hoje.getTime() + 2 * 86400000).getDate(); // demo: vence em 2 dias
        ok({
          ok: true, saldo: 3480.5, atualizadoEm: hoje.toISOString(),
          movimentos: [
            { data: d(1), descricao: 'Saque — farmácia', valor: -120 },
            { data: d(4), descricao: 'Pix recebido (aposentadoria)', valor: 1850 },
            { data: d(9), descricao: 'Aluguel pago ao Seu Zé', valor: -1200 },
            { data: d(15), descricao: 'Dinheiro em espécie guardado', valor: 300 },
            { data: d(22), descricao: 'Saque — mercado', valor: -200 }
          ],
          config: { nome: 'Pai', whatsapp: '5511999999999', aluguelDia: diaAluguel, aluguelValor: 1200, aluguelDiasAntes: 3, aluguelRecebedor: 'Seu Zé' }
        });
      }, 500);
    });
  }

  // ---------- PIN ----------
  function mostrarPin(msg, erro) {
    $('tela-inicio').hidden = true;
    $('tela-pin').hidden = false;
    $('pin-demo').hidden = !DEMO;
    var m = $('pin-msg');
    m.textContent = msg || 'Digite sua senha de 4 números';
    m.classList.toggle('erro', !!erro);
    estado.pinDigitado = '';
    pintarBolinhas();
  }
  function pintarBolinhas() {
    var bs = document.querySelectorAll('.pin-bolinhas i');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('cheia', i < estado.pinDigitado.length);
  }
  function teclaPin(btn) {
    if (estado.verificando) return;
    if (btn.hasAttribute('data-apagar')) estado.pinDigitado = estado.pinDigitado.slice(0, -1);
    else if (estado.pinDigitado.length < 4) estado.pinDigitado += btn.getAttribute('data-n');
    if (navigator.vibrate) navigator.vibrate(15);
    pintarBolinhas();
    if (estado.pinDigitado.length === 4) verificarPin(estado.pinDigitado);
  }
  function verificarPin(pin) {
    estado.verificando = true;
    estado.pinTentativa = pin;
    $('pin-msg').textContent = 'Conferindo…';
    api('saldo', { pin: pin }).then(function (r) {
      estado.verificando = false;
      if (!r.ok) {
        document.querySelector('.pin-bolinhas').classList.add('tremer');
        setTimeout(function () { document.querySelector('.pin-bolinhas').classList.remove('tremer'); }, 400);
        return mostrarPin(r.erro || 'Senha errada, tente de novo', true);
      }
      localStorage.setItem(LS.pin, pin);
      receberDados(r);
      mostrarInicio();
    }).catch(function () {
      estado.verificando = false;
      mostrarPin('Sem internet. Tente de novo.', true);
    });
  }

  // ---------- Tela inicial ----------
  function mostrarInicio() {
    $('tela-pin').hidden = true;
    $('tela-inicio').hidden = false;
    $('versao').textContent = 'Lulu Bank ' + VERSAO + (DEMO ? ' · demonstração' : '');
    if (estado.dados) desenhar();
    atualizarBotaoAvisos();
    if (location.hash === '#aluguel') {
      setTimeout(function () { $('cartao-aluguel').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300);
    }
  }

  function atualizar() {
    var b = $('btn-atualizar');
    b.classList.add('girando');
    return api('saldo').then(function (r) {
      if (!r.ok) {
        if (r.pinErrado) { localStorage.removeItem(LS.pin); return mostrarPin('Digite a senha de novo', true); }
        throw new Error(r.erro);
      }
      receberDados(r);
      desenhar();
    }).catch(function (e) {
      toast(e && e.message ? e.message : 'Sem internet agora. Mostrando o último saldo.');
    }).then(function () { b.classList.remove('girando'); });
  }

  function receberDados(r) {
    estado.dados = r;
    localStorage.setItem(LS.dados, JSON.stringify(r));
  }

  function desenhar() {
    var d = estado.dados, c = d.config || {};
    $('ola').textContent = 'Olá, ' + (c.nome || 'tudo bem') + '!';
    var quando = new Date(d.atualizadoEm);
    $('atualizado').textContent = 'Atualizado ' + quando.toLocaleDateString('pt-BR') + ' às ' +
      quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    desenharSaldo();

    var ul = $('lista-movs');
    ul.innerHTML = '';
    if (!d.movimentos || !d.movimentos.length) {
      ul.innerHTML = '<li class="vazio">Nenhuma movimentação ainda.</li>';
    } else {
      d.movimentos.forEach(function (m) {
        var li = document.createElement('li');
        var esq = document.createElement('span');
        esq.className = 'desc';
        esq.textContent = m.descricao;
        var dt = document.createElement('span');
        dt.className = 'data';
        dt.textContent = dataCurta(m.data);
        esq.appendChild(dt);
        var val = document.createElement('span');
        val.className = 'valor ' + (m.valor >= 0 ? 'mais' : 'menos');
        val.textContent = (m.valor >= 0 ? '+ ' : '− ') + moeda(Math.abs(m.valor));
        li.appendChild(esq); li.appendChild(val);
        ul.appendChild(li);
      });
    }
    desenharAluguel();
  }

  function desenharSaldo() {
    var esconder = localStorage.getItem(LS.olho) === '1';
    var s = $('saldo');
    s.textContent = esconder ? 'R$ ••••' : moeda(estado.dados.saldo);
    s.classList.toggle('escondido', esconder);
    $('btn-olho').setAttribute('aria-label', esconder ? 'Mostrar saldo' : 'Esconder saldo');
    $('btn-olho').textContent = esconder ? '🙈' : '👁';
  }

  // ---------- Aluguel ----------
  function proximoVencimento(dia) {
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var venc = function (a, m) { return new Date(a, m, Math.min(dia, new Date(a, m + 1, 0).getDate())); };
    var v = venc(hoje.getFullYear(), hoje.getMonth());
    if (v < hoje) v = venc(hoje.getFullYear(), hoje.getMonth() + 1);
    return { data: v, faltam: Math.round((v - hoje) / 86400000) };
  }
  function chaveMes(dt) { return dt.getFullYear() + '-' + (dt.getMonth() + 1); }

  function desenharAluguel() {
    var c = estado.dados.config || {};
    var card = $('cartao-aluguel');
    if (!c.aluguelDia) { card.hidden = true; return; }
    var pv = proximoVencimento(c.aluguelDia);
    var perto = pv.faltam <= (c.aluguelDiasAntes || 3);
    var pedido = localStorage.getItem(LS.aluguel) === chaveMes(pv.data);
    card.hidden = false;
    card.classList.toggle('urgente', perto && !pedido);
    $('aluguel-titulo').textContent = pv.faltam === 0 ? 'Aluguel vence HOJE' :
      perto ? 'Aluguel vence em ' + pv.faltam + (pv.faltam === 1 ? ' dia' : ' dias') : 'Próximo aluguel';
    $('aluguel-info').textContent = 'Dia ' + pv.data.getDate() + '/' + (pv.data.getMonth() + 1) +
      (c.aluguelValor ? ' · ' + moeda(c.aluguelValor) : '') + (c.aluguelRecebedor ? ' · ' + c.aluguelRecebedor : '');
    $('btn-aluguel').hidden = pedido || !perto;
    $('aluguel-ok').hidden = !pedido;
  }

  function pedirAluguel() {
    var c = estado.dados.config || {};
    var pv = proximoVencimento(c.aluguelDia);
    var mes = pv.data.toLocaleDateString('pt-BR', { month: 'long' });
    var msg = 'Oi filho! 🏠 Pode pagar o aluguel de ' + mes +
      (c.aluguelValor ? ' (' + moeda(c.aluguelValor) + ')' : '') +
      (c.aluguelRecebedor ? ' para o ' + c.aluguelRecebedor : '') +
      ' com o Pix do Lulu Bank?';
    localStorage.setItem(LS.aluguel, chaveMes(pv.data));
    abrirWhatsApp(msg);
    desenharAluguel();
  }

  // ---------- Saque ----------
  function abrirSaque() {
    estado.valorCentavos = 0;
    pintarValor();
    $('dlg-saque').showModal();
    setTimeout(function () { $('valor-saque').focus(); }, 50);
  }
  function pintarValor() {
    var reais = estado.valorCentavos / 100;
    $('valor-saque').value = moeda(reais);
    $('btn-enviar-saque').disabled = estado.valorCentavos <= 0;
    var aviso = $('aviso-saldo');
    var saldo = estado.dados ? estado.dados.saldo : 0;
    if (reais > saldo) {
      aviso.hidden = false;
      aviso.textContent = 'Esse valor é maior que o seu saldo (' + moeda(saldo) + '). Você ainda pode pedir, mas vamos conversar. 🙂';
    } else aviso.hidden = true;
  }
  function digitarValor(e) {
    // Máscara de "caixa eletrônico": cada número empurra os centavos.
    var so = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
    estado.valorCentavos = Number(so || 0);
    pintarValor();
  }
  function enviarSaque(e) {
    e.preventDefault();
    var valor = moeda(estado.valorCentavos / 100);
    var msg = 'Oi filho! 💸 Quero sacar ' + valor + ' do Lulu Bank. Vou te mandar um áudio explicando o motivo.';
    $('dlg-saque').close();
    abrirWhatsApp(msg);
    toast('Agora grave um áudio no WhatsApp contando o motivo 🎤', 6000);
  }

  function abrirWhatsApp(texto) {
    var c = (estado.dados && estado.dados.config) || {};
    var num = String(c.whatsapp || '').replace(/\D/g, '');
    if (!num) return toast('O número do WhatsApp não foi configurado na planilha.');
    window.location.href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(texto);
  }

  // ---------- Notificações (Firebase Cloud Messaging) ----------
  var pushPossivel = 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;
  var firebasePronto = !!(CFG.FIREBASE && CFG.FIREBASE.apiKey && CFG.VAPID_KEY);

  function atualizarBotaoAvisos() {
    var mostrar = pushPossivel && (DEMO || firebasePronto) &&
      !(Notification.permission === 'granted' && localStorage.getItem(LS.push) === '1');
    $('btn-avisos').hidden = !mostrar;
  }

  function carregarScript(src) {
    return new Promise(function (ok, erro) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = erro;
      document.head.appendChild(s);
    });
  }

  function ativarAvisos() {
    if (DEMO) {
      return Notification.requestPermission().then(function (p) {
        if (p !== 'granted') return toast('Os avisos foram bloqueados. Dá para liberar nas configurações do Chrome.');
        localStorage.setItem(LS.push, '1');
        navigator.serviceWorker.ready.then(function (reg) {
          reg.showNotification('🏠 Aluguel chegando', { body: 'Exemplo: o aluguel vence em 2 dias. Toque para pagar com o Lulu Bank.', icon: 'icons/icon-192.png' });
        });
        atualizarBotaoAvisos();
      });
    }
    var reg;
    Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Os avisos foram bloqueados. Dá para liberar nas configurações do Chrome.');
      return navigator.serviceWorker.ready;
    }).then(function (r) {
      reg = r;
      var v = 'https://www.gstatic.com/firebasejs/10.12.2/';
      return carregarScript(v + 'firebase-app-compat.js').then(function () { return carregarScript(v + 'firebase-messaging-compat.js'); });
    }).then(function () {
      if (!firebase.apps.length) firebase.initializeApp(CFG.FIREBASE);
      return firebase.messaging().getToken({ vapidKey: CFG.VAPID_KEY, serviceWorkerRegistration: reg });
    }).then(function (token) {
      if (!token) throw new Error('Não consegui ativar os avisos.');
      return api('registrarPush', { token: token, aparelho: navigator.userAgent.slice(0, 120) });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.erro);
      localStorage.setItem(LS.push, '1');
      atualizarBotaoAvisos();
      toast('Pronto! Você vai receber o aviso do aluguel. 🔔');
    }).catch(function (e) {
      toast((e && e.message) || 'Não consegui ativar os avisos.');
    });
  }

  // ---------- Instalar o app ----------
  var promptInstalar = null;
  var ehAndroid = /Android/i.test(navigator.userAgent);

  function jaInstalado() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ||
      localStorage.getItem('lulu_instalado') === '1';
  }
  function atualizarBotaoInstalar() {
    // Mostra quando o Chrome oferece a instalação, ou em Android como plano B (abre a ajuda).
    var mostrar = !jaInstalado() && (!!promptInstalar || ehAndroid);
    var bs = document.querySelectorAll('[data-instalar]');
    for (var i = 0; i < bs.length; i++) bs[i].hidden = !mostrar;
  }
  function instalar() {
    if (!promptInstalar) return $('dlg-instalar').showModal();
    promptInstalar.prompt();
    promptInstalar.userChoice.then(function (r) {
      if (r.outcome === 'accepted') toast('Instalando… o ícone vai aparecer na tela do celular. 🎉', 6000);
      promptInstalar = null;
      atualizarBotaoInstalar();
    });
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();          // guardamos para disparar no nosso botão grande
    promptInstalar = e;
    atualizarBotaoInstalar();
  });
  window.addEventListener('appinstalled', function () {
    localStorage.setItem('lulu_instalado', '1');
    promptInstalar = null;
    atualizarBotaoInstalar();
  });

  // ---------- Início ----------
  function ligarEventos() {
    $('tela-pin').querySelector('.teclado').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) teclaPin(b);
    });
    document.addEventListener('keydown', function (e) {
      if ($('tela-pin').hidden) return;
      if (/^\d$/.test(e.key)) teclaPin({ hasAttribute: function () { return false; }, getAttribute: function () { return e.key; } });
      if (e.key === 'Backspace') teclaPin({ hasAttribute: function () { return true; } });
    });
    $('btn-atualizar').addEventListener('click', atualizar);
    $('btn-olho').addEventListener('click', function () {
      localStorage.setItem(LS.olho, localStorage.getItem(LS.olho) === '1' ? '0' : '1');
      desenharSaldo();
    });
    $('btn-saque').addEventListener('click', abrirSaque);
    $('btn-cancelar').addEventListener('click', function () { $('dlg-saque').close(); });
    $('valor-saque').addEventListener('input', digitarValor);
    $('form-saque').addEventListener('submit', enviarSaque);
    document.querySelector('.chips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-soma]');
      if (!b) return;
      estado.valorCentavos += Number(b.getAttribute('data-soma')) * 100;
      pintarValor();
    });
    $('btn-aluguel').addEventListener('click', pedirAluguel);
    $('btn-avisos').addEventListener('click', ativarAvisos);
    var bsInst = document.querySelectorAll('[data-instalar]');
    for (var i = 0; i < bsInst.length; i++) bsInst[i].addEventListener('click', instalar);
    $('btn-instalar-ok').addEventListener('click', function () { $('dlg-instalar').close(); });
    atualizarBotaoInstalar();
    $('btn-sair').addEventListener('click', function () {
      if (!confirm('Sair do Lulu Bank neste celular?')) return;
      localStorage.removeItem(LS.pin);
      localStorage.removeItem(LS.dados);
      estado.dados = null;
      mostrarPin();
    });
    // Ao voltar do WhatsApp, recarrega o saldo.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !$('tela-inicio').hidden) atualizar();
    });
  }

  function iniciar() {
    ligarEventos();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    if (!localStorage.getItem(LS.pin)) return mostrarPin();
    try { estado.dados = JSON.parse(localStorage.getItem(LS.dados)); } catch (e) {}
    if (estado.dados) { mostrarInicio(); atualizar(); }
    else { mostrarInicio(); $('lista-movs').innerHTML = '<li class="vazio">Carregando…</li>'; atualizar(); }
  }

  iniciar();
})();
