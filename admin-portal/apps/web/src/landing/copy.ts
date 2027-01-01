export type Lang = 'pt' | 'en';

export interface Copy {
  signIn: string;
  signUp: string;
  tagline: string;
  title: string;
  lead: string;
  tvBadge: string;
  howTitle: string;
  steps: { title: string; text: string }[];
  featuresTitle: string;
  features: { title: string; text: string }[];
  installTitle: string;
  installLead: string;
  displayApp: { name: string; text: string };
  operatorApp: { name: string; text: string };
  download: string;
  android: string;
  downloaderTitle: string;
  downloaderSteps: string[];
  optionalTitle: string;
  optionalText: string;
  footer: string;
  switchTo: string;
}

export const COPY: Record<Lang, Copy> = {
  pt: {
    signIn: 'Entrar',
    signUp: 'Criar conta',
    tagline: 'Gestão de filas',
    title: 'As senhas do seu balcão, na televisão',
    lead: 'Mostre a senha chamada num ecrã e chame a seguinte de um botão. Configure tudo num portal, sem instalar servidores: crie a conta, instale a app na televisão e comece.',
    tvBadge: 'A chamar',
    howTitle: 'Como se usa',
    steps: [
      {
        title: 'Crie a conta',
        text: 'Entre com a conta Google. A conta nasce com um estabelecimento, uma fila e lugar para 3 televisões.',
      },
      {
        title: 'Instale a app na televisão',
        text: 'Descarregue a app de ecrã com a Downloader e abra-a: a televisão mostra um código e um QR.',
      },
      {
        title: 'Junte a televisão',
        text: 'No portal, escolha Add a TV e escreva o código. O ecrã passa a mostrar as filas escolhidas.',
      },
      {
        title: 'Chame as senhas',
        text: 'No balcão, a app de operador chama o número seguinte e a televisão atualiza-se.',
      },
    ],
    featuresTitle: 'O que tem',
    features: [
      {
        title: 'Senhas grandes e claras',
        text: 'O número chamado e o balcão, legíveis à distância.',
      },
      { title: '3 televisões incluídas', text: 'Cada conta começa com lugar para três ecrãs.' },
      { title: 'Vários estabelecimentos', text: 'Uma só conta para todas as lojas ou clínicas.' },
      {
        title: 'Vídeo e composições',
        text: 'Passe vídeos ao lado das senhas, com a composição que preferir.',
      },
      {
        title: 'Equipa e convites',
        text: 'Convide gestores e operadores por email, com o papel de cada um.',
      },
      { title: 'App de operador', text: 'Chame e reponha senhas a partir de uma caixa no balcão.' },
    ],
    installTitle: 'Descarregue as apps',
    installLead:
      'Ficheiros APK para Android. A app de ecrã vai na televisão; a de operador, na caixa do balcão.',
    displayApp: { name: 'App de ecrã (televisão)', text: 'Mostra as senhas chamadas e os vídeos.' },
    operatorApp: {
      name: 'App de operador (balcão)',
      text: 'Chama o número seguinte e repõe a fila.',
    },
    download: 'Descarregar',
    android: 'Android 8.0 ou mais recente',
    downloaderTitle: 'Instalar numa Google TV com a Downloader',
    downloaderSteps: [
      'Na televisão, abra a Play Store e instale a app Downloader.',
      'Abra Definições, Aplicações, Segurança e restrições, Fontes desconhecidas, e ative a Downloader.',
      'Abra a Downloader, escreva o endereço qms.sousadax.cloud/tv e escolha Ir.',
      'Quando o descarregamento acabar, escolha Instalar e depois Abrir.',
    ],
    optionalTitle: 'Opcional: atualizações automáticas',
    optionalText:
      'Em Android 12 ou mais recente, a app atualiza-se sozinha se lhe der duas permissões. Em Definições, Aplicações, Segurança e restrições, Fontes desconhecidas, ative a Queue Display. Em Definições, Aplicações, Acesso especial a apps, Apresentar sobre outras apps, ative a Queue Display.',
    footer: 'Gestão de filas. Sem cookies nem rastreio.',
    switchTo: 'English',
  },
  en: {
    signIn: 'Sign in',
    signUp: 'Create account',
    tagline: 'Queue management',
    title: 'Your counter’s queue numbers, on the TV',
    lead: 'Show the called number on a screen and call the next one with a button. Set it all up in a portal, with no servers to run: create an account, install the app on the TV and start.',
    tvBadge: 'Now calling',
    howTitle: 'How it works',
    steps: [
      {
        title: 'Create your account',
        text: 'Sign in with Google. The account starts with one establishment, one queue and room for 3 TVs.',
      },
      {
        title: 'Install the app on the TV',
        text: 'Download the display app with Downloader and open it: the TV shows a code and a QR.',
      },
      {
        title: 'Add the TV',
        text: 'In the portal, choose Add a TV and type the code. The screen then shows the queues you pick.',
      },
      {
        title: 'Call numbers',
        text: 'At the counter, the operator app calls the next number and the TV updates.',
      },
    ],
    featuresTitle: 'What you get',
    features: [
      {
        title: 'Big, clear numbers',
        text: 'The called number and counter, readable from across the room.',
      },
      { title: '3 TVs included', text: 'Every account starts with room for three screens.' },
      { title: 'Several establishments', text: 'One account for all your shops or clinics.' },
      {
        title: 'Video and layouts',
        text: 'Play videos next to the numbers, in the layout you prefer.',
      },
      {
        title: 'Team and invitations',
        text: 'Invite managers and operators by email, each with a role.',
      },
      { title: 'Operator app', text: 'Call and reset numbers from a box at the counter.' },
    ],
    installTitle: 'Download the apps',
    installLead:
      'APK files for Android. The display app goes on the TV; the operator app on the counter box.',
    displayApp: { name: 'Display app (TV)', text: 'Shows the called numbers and videos.' },
    operatorApp: {
      name: 'Operator app (counter)',
      text: 'Calls the next number and resets the queue.',
    },
    download: 'Download',
    android: 'Android 8.0 or newer',
    downloaderTitle: 'Install on a Google TV with Downloader',
    downloaderSteps: [
      'On the TV, open the Play Store and install the Downloader app.',
      'Open Settings, Apps, Security & Restrictions, Unknown sources, and turn on Downloader.',
      'Open Downloader, type qms.sousadax.cloud/tv and choose Go.',
      'When the download ends, choose Install and then Open.',
    ],
    optionalTitle: 'Optional: automatic updates',
    optionalText:
      'On Android 12 or newer the app updates itself if you give it two permissions. In Settings, Apps, Security & Restrictions, Unknown sources, turn on Queue Display. In Settings, Apps, Special app access, Display over other apps, turn on Queue Display.',
    footer: 'Queue management. No cookies, no tracking.',
    switchTo: 'Português',
  },
};
