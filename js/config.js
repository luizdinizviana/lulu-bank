// Configuração do Lulu Bank. Usado pela página e pelo service worker.
// Com API_URL vazio, o app roda em MODO DEMONSTRAÇÃO (dados de exemplo, PIN 1234).
self.LULU_CONFIG = {
  // URL do Apps Script publicado como "App da Web" (termina em /exec).
  API_URL: 'https://script.google.com/macros/s/AKfycbzf_Cspos6Jv04wnLskJeCfFIRvYQ5XcgMH6WIk-CdBf2R4e6Mxk_lDbwwiuP58mhnW2A/exec',

  // Firebase (Configurações do projeto > Geral > Seus apps > App da Web).
  FIREBASE: {
    apiKey: 'AIzaSyC4J6mNGN8QkGfOrfTzBfulO16_Lo1b70M',
    authDomain: 'lulu-bank-609ad.firebaseapp.com',
    projectId: 'lulu-bank-609ad',
    storageBucket: 'lulu-bank-609ad.firebasestorage.app',
    messagingSenderId: '939384841585',
    appId: '1:939384841585:web:e5142b634e8f62261102d0'
  },
  // Firebase > Configurações do projeto > Cloud Messaging > Certificados push da Web (par de chaves).
  VAPID_KEY: 'BDJRZHqLbqMb1q8EQDONYmhRJ8iZ6AsuCaU1UQg2wtOp3dUP3ImS5QK-oXIsqEzH2Ad6Bv2FUtG_TQPUDLNc_g4'
};
