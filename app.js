(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const fmt = (n) => new Intl.NumberFormat('fi-FI').format(n);
  const rand = (max) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % max; };
  const storeKey = 'nova-casino-v1';
  let data;
  try { data = JSON.parse(localStorage.getItem(storeKey)) || { users: {} }; } catch { data = { users: {} }; }
  if (!data.users || typeof data.users !== 'object') data = { users: {} };
  let current = sessionStorage.getItem('nova-session') || '';
  let activeGame = null, authMode = 'login', blackjack = null, memory = null, memoryTimer = null, toastTimer = null, roundTimer = null, roundInterval = null, busy = false, hilo = null, treasure = null, poker = null, selectedBet = null;
  const RTP = 0.8;
  const fairPayout = amount => Math.floor(amount) + (rand(1000000) < Math.round((amount % 1) * 1000000) ? 1 : 0);
  const names = { slots: 'Yksikätinen', roulette: 'Ruletti', blackjack: 'Blackjack', dice: 'Dice Duel', memory: 'Muistitähti', hilo: 'Korkeampi vai matalampi', treasure: 'Aarrejahti', poker: 'Videopokeri' };
  const save = () => localStorage.setItem(storeKey, JSON.stringify(data));
  const account = () => {
    const a = current === 'admin' ? (data.admin ||= { balance: 1000 }) : data.users[current];
    if (a) { a.limits ||= {maxStake:0,dailyLimit:0,day:'',spent:0,coolOffUntil:0}; a.stats ||= {deposited:1000,staked:0,paid:0}; }
    return a;
  };
  const validSession = () => current === 'admin' || !!data.users[current];
  if (!validSession()) { current = ''; sessionStorage.removeItem('nova-session'); }
  const balance = () => account()?.balance ?? 0;
  function updateHeader() {
    $('#balancePill').classList.toggle('hidden', !current);
    $('#accountButton').textContent = current ? current + ' · Tili' : 'Kirjaudu';
    $('#balanceText').textContent = fmt(balance());
    $('#gameBalance').textContent = fmt(balance());
    $('#registerButton').classList.toggle('hidden', !!current);
  }
  function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.remove('hidden'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), 3500); }
  function openAuth(mode = 'login') { authMode = mode; setAuthTab(); $('#authOverlay').classList.remove('hidden'); $('#username').focus(); }
  function closeAuth() { $('#authOverlay').classList.add('hidden'); $('#authError').classList.add('hidden'); $('#authForm').reset(); }
  function setAuthTab() {
    $('#loginTab').classList.toggle('active', authMode === 'login'); $('#registerTab').classList.toggle('active', authMode === 'register');
    $('#loginTab').setAttribute('aria-selected', String(authMode === 'login')); $('#registerTab').setAttribute('aria-selected', String(authMode === 'register'));
    document.querySelectorAll('.register-only').forEach(el => el.classList.toggle('hidden', authMode !== 'register'));
    $('#passwordConfirm').required = authMode === 'register'; $('#password').autocomplete = authMode === 'register' ? 'new-password' : 'current-password';
    $('#authTitle').textContent = authMode === 'login' ? 'Tervetuloa NOVAan' : 'Luo demotili';
    $('#authSubmit').textContent = authMode === 'login' ? 'Kirjaudu sisään' : 'Rekisteröidy';
    $('#authError').classList.add('hidden');
  }
  function authError(message) { $('#authError').textContent = message; $('#authError').classList.remove('hidden'); }
  async function passwordHash(password, salt) {
    const bytes = new TextEncoder().encode(salt + ':' + password);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  $('#authForm').addEventListener('submit', async event => {
    event.preventDefault();
    const username = $('#username').value.trim().toLowerCase(), password = $('#password').value;
    if (!/^[a-z0-9_äöå-]{3,24}$/i.test(username)) return authError('Tunnus: 3–24 merkkiä, kirjaimia, numeroita, _ tai -.');
    if (authMode === 'register') {
      if (username === 'admin' || data.users[username]) return authError('Tunnus on jo käytössä.');
      if (password.length < 4) return authError('Salasanassa on oltava vähintään 4 merkkiä.');
      if (password !== $('#passwordConfirm').value) return authError('Salasanat eivät täsmää.');
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      data.users[username] = { salt, hash: await passwordHash(password, salt), balance: 1000 }; save();
    } else if (!(username === 'admin' && password === 'admin')) {
      const user = data.users[username];
      if (!user || user.hash !== await passwordHash(password, user.salt)) return authError('Virheellinen tunnus tai salasana.');
    }
    current = username; sessionStorage.setItem('nova-session', current); updateHeader(); closeAuth(); updateLimitStatus(); toast('Tervetuloa, ' + current + '!');
    if (pendingGame) { const game = pendingGame; pendingGame = null; openGame(game); }
  });
  let pendingGame = null;
  $('#loginTab').addEventListener('click', () => { authMode = 'login'; setAuthTab(); });
  $('#registerTab').addEventListener('click', () => { authMode = 'register'; setAuthTab(); });
  $('#registerButton').addEventListener('click', () => openAuth('register'));
  function accountMenu() {
    if (!current) return openAuth();
    const old = $('#accountMenu'); if (old) { old.remove(); return; }
    const menu = document.createElement('div'); menu.id = 'accountMenu'; menu.className = 'account-menu';
    menu.innerHTML = '<strong>Demotili · '+fmt(balance())+' krediittiä</strong><button id="depositDemo">Siirrä 500 demokrediittiä</button><button id="resetBalance">Palauta saldo 1 000:een</button><button id="logout">Kirjaudu ulos</button>';
    $('#accountButton').parentElement.append(menu);
    $('#depositDemo').onclick = () => { account().balance += 500; account().stats.deposited += 500; save(); updateHeader(); menu.remove(); toast('500 leikkikrediittiä siirretty demotilille.'); };
    $('#resetBalance').onclick = () => { account().balance = 1000; save(); updateHeader(); menu.remove(); if (activeGame) renderGame(); toast('Leikkikrediitit palautettu.'); };
    $('#logout').onclick = () => { closeGame(); current = ''; sessionStorage.removeItem('nova-session'); menu.remove(); updateHeader(); toast('Kirjauduit ulos.'); };
  }
  $('#accountButton').addEventListener('click', accountMenu);
  document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => button.dataset.close === 'auth' ? closeAuth() : closeGame()));
  document.querySelectorAll('.overlay').forEach(overlay => overlay.addEventListener('click', e => { if (e.target === overlay) overlay.id === 'authOverlay' ? closeAuth() : closeGame(); }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeAuth(); closeGame(); $('#accountMenu')?.remove(); } });
  document.querySelectorAll('.filter').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.filter').forEach(b => b.classList.toggle('active', b === button));
    document.querySelectorAll('.game-card').forEach(card => card.classList.toggle('hidden', button.dataset.filter !== 'all' && card.dataset.category !== button.dataset.filter));
  }));
  document.querySelector('a[href="#pokeri"]').addEventListener('click', () => document.querySelector('[data-filter="all"]').click());
  document.querySelectorAll('[data-game]').forEach(card => card.addEventListener('click', () => openGame(card.dataset.game)));
  document.querySelectorAll('[data-open-game]').forEach(button => button.addEventListener('click', () => openGame(button.dataset.openGame)));
  const gameHelp = {
    slots:'Kolme rullaa ja yksi voittolinja. Kolme samaa maksaa 6,3× ja kaksi samaa 1,5×. Kuudella yhtä todennäköisellä symbolilla laskennallinen palautus on tasan 80 % pitkällä aikavälillä.',
    roulette:'Eurooppalainen pyörä: numerot 0–36. Valitse väri, parillisuus, puolikas, tusina tai tarkka numero. Nolla häviää kaikissa muissa paitsi osuvassa numerovedossa. NOVA-demon kertoimet on asetettu 80 %:n laskennalliseen palautukseen; ne poikkeavat tavallisista rulettikertoimista.',
    dice:'Kaksi reilua kuusisivuista noppaa. Arvaa alle 7, yli 7, tasan 7 tai tarkka summa. Tarkassa summassa todennäköisyys riippuu yhdistelmien määrästä. Kertoimet perustuvat 80 %:n laskennalliseen palautukseen.',
    treasure:'Yksi kolmesta arkusta sisältää jalokiven. Oikea valinta maksaa 2,4× panoksen. Jokainen sijainti arvotaan uudelleen. Laskennallinen palautus on 80 %.',
    blackjack:'Tavoite on saada lähemmäs 21:tä kuin jakaja ylittämättä sitä. Ässä on 1 tai 11. Jakaja ottaa alle 17:ssä ja jää 17:ään, myös pehmeään 17:ään. Aloituskäden blackjack maksaa 3:2, tavallinen voitto 1:1, tasapeli palauttaa panoksen. Kahdella kortilla voit tuplata: saat yhden lisäkortin ja jäät. Pelin palautus riippuu valinnoista, eikä 80 % ole sille kiinteä lupaus.',
    hilo:'Arvaa onko seuraava kortti korkeampi vai matalampi. Ässä on korkein; tasapeli ei katkaise putkea. Voit lunastaa onnistuneen arvauksen jälkeen tai jatkaa neljään asti. Valinnat vaikuttavat palautukseen.',
    memory:'Katso symbolit yksi kerrallaan ja toista sarja. Kolme kierrosta, joissa on 3, 4 ja 5 symbolia. Väärä valinta päättää pelin. Palautus riippuu muistisuorituksesta.',
    poker:'Saat viisi korttia 52 kortin pakasta. Valitse pidettävät kortit, vaihda loput kerran ja voita näkyvän voittotaulukon mukaan. Voittokäsi alkaa jätkäparista. Palautus riippuu pidettävistä korteista.'
  };
  function openGame(game) {
    if (!current) { pendingGame = game; return openAuth(); }
    if(pendingFinish){pendingFinish();pendingFinish=null;}
    clearTimeout(roundTimer); clearInterval(roundInterval); busy = false;
    activeGame = game; blackjack = null; memory = null; hilo = null; treasure = null; poker = null; $('#gameTitle').textContent = names[game]; $('#gameOverlay').classList.remove('hidden'); $('#gameHelp').textContent=gameHelp[game]; $('#gameHelp').classList.add('hidden'); $('#gameHelpToggle').setAttribute('aria-expanded','false'); renderGame();
  }
  function closeGame() { clearTimeout(memoryTimer); if(pendingFinish){pendingFinish();pendingFinish=null;} clearTimeout(roundTimer); clearInterval(roundInterval); busy = false; $('#gameOverlay').classList.add('hidden'); activeGame = null; blackjack = null; memory = null; hilo = null; treasure = null; poker = null; }
  function validateStake(n, message) {
    if (!Number.isInteger(n) || n < 1) { message('Syötä kokonainen panos, vähintään 1 krediitti.'); return false; }
    if (!current) { message('Kirjaudu sisään ennen pelaamista.'); openAuth(); return false; }
    const a=account(), l=a.limits, day=new Date().toLocaleDateString('sv-SE');
    if(l.day!==day){l.day=day;l.spent=0;save();}
    if(l.coolOffUntil>Date.now()){message('Pelitauko on voimassa '+new Date(l.coolOffUntil).toLocaleString('fi-FI')+' asti.');return false;}
    if(n>balance()){message('Saldo ei riitä. Lisää leikkikrediittejä tilivalikosta.');return false;}
    if(l.maxStake&&n>l.maxStake){message('Panos ylittää asettamasi kierrosrajan.');return false;}
    if(l.dailyLimit&&l.spent+n>l.dailyLimit){message('Päivän panosraja on täynnä.');return false;}
    return true;
  }
  function stake() { const n=Number($('#stake')?.value); return validateStake(n,gameMessage)?n:null; }
  function debit(n) { const a=account();a.balance-=n;a.stats.staked+=n;a.limits.spent+=n;save();updateHeader();updateLimitStatus(); }
  function credit(n) { const a=account();a.balance+=n;a.stats.paid+=n;save();updateHeader(); }
  function gameMessage(message) { $('#gameMessage').textContent = message; }
  function controls(extra = '', action = 'Pelaa') { return `<div class="game-controls"><div class="field"><label for="stake">Panos · krediittiä</label><input class="stake-input" id="stake" type="number" min="1" step="1" value="20"></div>${extra}<button class="button button-primary" id="playButton">${action}</button></div><p class="game-message" id="gameMessage" role="status"></p>`; }
  $('#gameHelpToggle').onclick=()=>{const el=$('#gameHelp'),visible=el.classList.toggle('hidden');$('#gameHelpToggle').setAttribute('aria-expanded',String(!visible));$('#gameHelpToggle').textContent=visible?'Näytä peliohjeet ja palautus':'Piilota peliohjeet';};
  const wheelNumbers = [0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
  const redNumbers = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
  function colorOf(n) { return n===0?'green':redNumbers.has(n)?'red':'black'; }
  let pendingFinish=null;
  function animateRound(duration, step, finish) {
    busy=true; $('#playButton').disabled=true; step();
    roundInterval=setInterval(step,80);
    pendingFinish=()=>{clearInterval(roundInterval);roundInterval=null;busy=false;$('#playButton').disabled=false;finish();};
    roundTimer=setTimeout(()=>{const settle=pendingFinish;pendingFinish=null;settle?.();},duration);
  }
  function renderGame() {
    if (!activeGame) return; updateHeader();
    const el = $('#gameContent');
    if (activeGame === 'slots') {
      el.innerHTML = '<div class="game-stage slot-stage"><div class="machine-top">NOVA · YKSIKÄTINEN</div><div class="payline"></div><div class="reels" id="reels"><span class="reel">7</span><span class="reel bar">BAR</span><span class="reel">7</span></div><div class="machine-lights">● ● ● ● ● ● ●</div></div>'+controls('','Pyöräytä')+'<p class="game-description">Kolme samaa: 6,3× · kaksi samaa: 1,5×. Laskennallinen palautus 80 %.</p>';
      $('#playButton').onclick=()=>{ if(busy)return; const n=stake();if(n===null)return;debit(n);
  const symbols=['7','BAR','◆','♥','♣','●'], result=Array.from({length:3},()=>symbols[rand(symbols.length)]);
        gameMessage('Kiekot pyörivät…');$('#reels').classList.add('spinning');
        animateRound(1200,()=>{$('#reels').innerHTML=Array.from({length:3},()=>{const x=symbols[rand(6)];return '<span class="reel '+(x==='BAR'?'bar':'')+'">'+x+'</span>';}).join('');},()=>{
          $('#reels').classList.remove('spinning');$('#reels').innerHTML=result.map(x=>'<span class="reel land '+(x==='BAR'?'bar':'')+'">'+x+'</span>').join('');
          const matches=new Set(result).size, won=matches===1?fairPayout(n*6.3):matches===2?fairPayout(n*1.5):0;
          if(won)credit(won);gameMessage(won?'✦ VOITTO! '+fmt(won)+' krediittiä':'Tällä kertaa ei osunut. Uusi pyöräytys?');
        });
      };
    } else if(activeGame==='roulette'){
      el.innerHTML='<div class="game-stage roulette-stage"><div class="wheel-pointer">▼</div><div class="roulette-disc" id="rouletteDisc"><div class="wheel-center" id="rouletteResult">0</div></div><div class="roulette-caption">EUROOPPALAINEN RULETTI · 0–36</div></div>'+controls('<div class="field"><label for="rouletteBet">Veikkaus</label><select id="rouletteBet"><option value="red">Punainen · 1,64×</option><option value="black">Musta · 1,64×</option><option value="even">Parillinen · 1,64×</option><option value="odd">Pariton · 1,64×</option><option value="low">1–18 · 1,64×</option><option value="high">19–36 · 1,64×</option><option value="dozen1">1. tusina · 2,47×</option><option value="dozen2">2. tusina · 2,47×</option><option value="dozen3">3. tusina · 2,47×</option><option value="number">Valitse numero · 29,6×</option></select></div><div class="field hidden" id="numberField"><label for="chosenNumber">Numero 0–36</label><input class="stake-input" id="chosenNumber" type="number" min="0" max="36" step="1" value="7"></div>','Pyöräytä')+'<p class="game-description">Nolla häviää muissa kuin numerovedoissa. NOVA-demon kertoimet: laskennallinen RTP 80 %.</p>';
      $('#rouletteBet').onchange=()=>$('#numberField').classList.toggle('hidden',$('#rouletteBet').value!=='number');
      $('#playButton').onclick=()=>{if(busy)return;const n=stake();if(n===null)return;const bet=$('#rouletteBet').value, chosen=Number($('#chosenNumber').value);
        if(bet==='number'&&(!Number.isInteger(chosen)||chosen<0||chosen>36)){gameMessage('Valitse numero väliltä 0–36.');return;}
        debit(n);const value=wheelNumbers[rand(37)], disc=$('#rouletteDisc');disc.classList.remove('wheel-spin');void disc.offsetWidth;disc.classList.add('wheel-spin');
        gameMessage('Kuula pyörii…');busy=true;$('#playButton').disabled=true;
        pendingFinish=()=>{busy=false;disc.classList.remove('wheel-spin');$('#playButton').disabled=false;const color=colorOf(value),r=$('#rouletteResult');
          r.textContent=value;r.className='wheel-center '+color;
          const win=bet==='number'?chosen===value:value!==0&&(bet===color||bet==='even'&&value%2===0||bet==='odd'&&value%2===1||bet==='low'&&value<=18||bet==='high'&&value>=19||bet==='dozen1'&&value<=12||bet==='dozen2'&&value>=13&&value<=24||bet==='dozen3'&&value>=25);
          const hits=bet==='number'?1:bet.startsWith('dozen')?12:18;
          const payout=win?fairPayout(n*RTP*37/hits):0;if(payout)credit(payout);
          gameMessage(win?'✦ Numero '+value+'! Voitit '+fmt(payout)+' krediittiä.':'Numero '+value+' · '+({red:'punainen',black:'musta',green:'vihreä'}[color])+'. Ei voittoa.');
        };
        roundTimer=setTimeout(()=>{const settle=pendingFinish;pendingFinish=null;settle?.();},1800);
      };
    } else if(activeGame==='dice'){
      el.innerHTML='<div class="game-stage dice-stage"><div class="table-label">DICE DUEL</div><div class="dice-pair" id="diceResult"><span>⚀</span><span>⚀</span></div><div class="dice-total" id="diceTotal">Arvaa summa ennen heittoa</div></div>'+controls('<div class="field"><label for="diceBet">Veikkaus</label><select id="diceBet"><option value="low">Alle 7 · 1,92×</option><option value="high">Yli 7 · 1,92×</option><option value="seven">Tasan 7 · 4,8×</option><option value="exact">Tarkka summa · vaihtuva kerroin</option></select></div><div class="field hidden" id="exactField"><label for="exactTotal">Tarkka summa</label><select id="exactTotal">'+Array.from({length:11},(_,i)=>'<option value="'+(i+2)+'">'+(i+2)+'</option>').join('')+'</select></div>','Heitä noppia')+'<p class="game-description">Kertoimet perustuvat 80 %:n laskennalliseen palautukseen.</p>';
      $('#diceBet').onchange=()=>$('#exactField').classList.toggle('hidden',$('#diceBet').value!=='exact');
      $('#playButton').onclick=()=>{if(busy)return;const n=stake();if(n===null)return;const bet=$('#diceBet').value, exact=Number($('#exactTotal').value);debit(n);
        const a=rand(6)+1,b=rand(6)+1,sum=a+b,faces='⚀⚁⚂⚃⚄⚅';
        gameMessage('Nopat lentävät…');$('#diceResult').classList.add('tumbling');
        animateRound(720,()=>{$('#diceResult').innerHTML='<span>'+faces[rand(6)]+'</span><span>'+faces[rand(6)]+'</span>';},()=>{
          $('#diceResult').classList.remove('tumbling');$('#diceResult').innerHTML='<span>'+faces[a-1]+'</span><span>'+faces[b-1]+'</span>';
          $('#diceTotal').textContent='SUMMA '+sum;
          const win=bet==='exact'?sum===exact:bet==='seven'?sum===7:bet==='low'?sum<7:sum>7;
          const combinations=6-Math.abs(7-exact), hits=bet==='exact'?combinations:bet==='seven'?6:15;
          const payout=win?fairPayout(n*RTP*36/hits):0;if(payout)credit(payout);
          gameMessage('Summa '+sum+'. '+(win?'Voitit '+fmt(payout)+' krediittiä!':'Ei voittoa.'));
        });
      };
    } else if(activeGame==='blackjack')renderBlackjack();
    else if(activeGame==='memory')renderMemory();
    else if(activeGame==='hilo')renderHilo();
    else if(activeGame==='treasure')renderTreasure();
    else if(activeGame==='poker')renderPoker();
  }
  let shoe=[];
  function drawCard(){
    if(!shoe.length){shoe=['♠','♥','♦','♣'].flatMap(suit=>Array.from({length:13},(_,i)=>({rank:i+1,suit})));
      for(let i=shoe.length-1;i>0;i--){const j=rand(i+1);[shoe[i],shoe[j]]=[shoe[j],shoe[i]];}}
    return shoe.pop();
  }
  function score(cards){ let sum=cards.reduce((s,c)=>s+(c.rank===1?11:Math.min(c.rank,10)),0), aces=cards.filter(c=>c.rank===1).length; while(sum>21&&aces-- >0)sum-=10; return sum; }
  function cardMarkup(c){
    const rank=[null,'A','2','3','4','5','6','7','8','9','10','J','Q','K'][c.rank];
    return '<span class="playing-card '+(['♥','♦'].includes(c.suit)?'red':'')+'" aria-label="'+rank+' '+c.suit+'"><span class="corner">'+rank+'<small>'+c.suit+'</small></span><span class="card-pip">'+c.suit+'</span><span class="corner bottom">'+rank+'<small>'+c.suit+'</small></span></span>';
  }
  function finishBlackjack(){ const b=blackjack; while(score(b.dealer)<17)b.dealer.push(drawCard()); const ps=score(b.player),ds=score(b.dealer); const payout=ps>21?0:ds>21||ps>ds?b.bet*2:ps===ds?b.bet:0; if(payout)credit(payout); b.done=true; b.message=payout===b.bet?'Tasapeli: panos palautui.':payout?`Voitit ${fmt(payout)} krediittiä!`:'Jakaja voitti tämän käden.'; renderBlackjack(); }
  function renderBlackjack(){
    const b=blackjack;
    $('#gameContent').innerHTML=`<div class="game-stage card-table"><div class="hand-title">JAKAJA ${b&&b.done?'· '+score(b.dealer):''}</div><div class="hand-row">${b?b.dealer.map((c,i)=>i===1&&!b.done?'<span class="playing-card back">✦</span>':cardMarkup(c)).join(''):'<span class="playing-card back">✦</span>'}</div><div class="hand-title">SINÄ ${b?'· '+score(b.player):''}</div><div class="hand-row">${b?b.player.map(cardMarkup).join(''):'<span class="playing-card back">✦</span>'}</div></div>${b&&!b.done?'<div class="game-controls"><button class="button button-primary" id="hitButton">Ota kortti</button><button class="button button-outline" id="standButton">Jää</button>'+(b.player.length===2?'<button class="button button-outline" id="doubleButton">Tuplaa</button>':'')+'</div>':controls('','Jaa kortit')}<p class="game-message" id="gameMessage" role="status">${b?.message||''}</p><p class="game-description">Jakaja ottaa kortin alle 17:ssä. Blackjack aloituskädellä maksaa 2,5× panoksen; muut voitot 2×. Tasapelissä panos palautuu.</p>`;
    if(b&&!b.done){ $('#hitButton').onclick=()=>{b.player.push(drawCard());if(score(b.player)>21){b.done=true;b.message='Yli 21. Tämä käsi hävisi.';renderBlackjack();}else renderBlackjack();};$('#standButton').onclick=finishBlackjack; if(b.player.length===2)$('#doubleButton').onclick=()=>{if(!validateStake(b.bet,gameMessage))return;debit(b.bet);b.bet*=2;b.player.push(drawCard());if(score(b.player)>21){b.done=true;b.message='Yli 21. Tämä käsi hävisi.';renderBlackjack();}else finishBlackjack();}; }
    else $('#playButton').onclick=()=>{
      const n=stake();if(n===null)return;debit(n);shoe=[];
      blackjack={bet:n,player:[drawCard(),drawCard()],dealer:[drawCard(),drawCard()],done:false,message:''};
      const playerNatural=score(blackjack.player)===21,dealerNatural=score(blackjack.dealer)===21;
      if(playerNatural||dealerNatural){
        const payout=playerNatural&&dealerNatural?n:playerNatural?Math.floor(n*2.5):0;
        if(payout)credit(payout);
        blackjack.done=true;
        blackjack.message=playerNatural&&dealerNatural?'Molemmilla blackjack · tasapeli.':playerNatural?'Blackjack! Voitit '+fmt(payout)+' krediittiä.':'Jakajalla blackjack.';
      }
      renderBlackjack();
    };
  }
  function renderHilo(){
    const h=hilo;
    const cards=h?'<div class="hilo-cards">'+cardMarkup(h.previous||h.card)+'<span class="hilo-arrow">→</span>'+(h.reveal?cardMarkup(h.reveal):'<span class="playing-card back">✦</span>')+'</div>':'<div class="hilo-cards"><span class="playing-card back">✦</span><span class="hilo-arrow">→</span><span class="playing-card back">✦</span></div>';
    $('#gameContent').innerHTML='<div class="game-stage card-table"><div class="table-label">KORKEAMPI VAI MATALAMPI</div>'+cards+'<div class="table-status">'+(h?'Putki '+h.streak+'/4 · lunastus '+fmt(h.bet*Math.pow(2,h.streak))+' krediittiä':'Arvaa seuraavan kortin arvo ja kasvata voittokerrointa')+'</div></div>'+
      (h&&!h.done?'<div class="game-controls hilo-controls"><button class="button button-primary" id="higher">Korkeampi ↑</button><button class="button button-primary" id="lower">Matalampi ↓</button><button class="button button-outline" id="collect" '+(h.streak?'':'disabled')+'>Lunasta</button></div>':controls('','Aloita uusi haaste'))+
      '<p class="game-message" id="gameMessage" role="status">'+(h?.message||'')+'</p><p class="game-description">Ässä on korkein. Tasasuuri kortti palauttaa arvauksen ja antaa uuden kortin. Neljä oikein maksaa 16× panoksen.</p>';
    if(!h||h.done){$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);shoe=[];hilo={bet:n,card:drawCard(),reveal:null,streak:0,done:false,message:'Valitse: korkeampi vai matalampi?'};renderHilo();};return;}
    function guess(higher){
      if(busy)return;
      const next=drawCard(),previous=h.card.rank===1?14:h.card.rank,current=next.rank===1?14:next.rank;
      h.previous=h.card;h.reveal=next;
      if(current===previous){h.message='Sama arvo! Arvaus ei katkaise putkea. Valitse uudelleen.';h.card=next;}
      else if((current>previous)===higher){h.streak++;h.card=next;
        if(h.streak===4){const payout=h.bet*16;credit(payout);h.done=true;h.message='✦ Neljä oikein! Voitit '+fmt(payout)+' krediittiä.';}
        else h.message='Oikein! Jatka tai lunasta '+fmt(h.bet*Math.pow(2,h.streak))+' krediittiä.';
      }else{h.done=true;h.message='Väärin tällä kertaa. Putki katkesi.';}
      renderHilo();
    }
    $('#higher').onclick=()=>guess(true);$('#lower').onclick=()=>guess(false);
    $('#collect').onclick=()=>{if(!h.streak)return;const payout=h.bet*Math.pow(2,h.streak);credit(payout);h.done=true;h.message='Lunastit '+fmt(payout)+' krediittiä!';renderHilo();};
  }
  function renderTreasure(){
    const t=treasure;
    const boxes=Array.from({length:3},(_,i)=>'<button class="treasure-box '+(t?.picked===i?'picked':'')+'" data-box="'+i+'" '+(!t||t.done?'disabled':'')+'><span class="box-lid">'+(t?.done?(t.winner===i?'◆':'✧'):'?')+'</span><small>ARKKU '+(i+1)+'</small></button>').join('');
    $('#gameContent').innerHTML='<div class="game-stage treasure-stage"><div class="table-label">YHDESSÄ ARKUSSA ON JALOKIVI</div><div class="treasure-boxes">'+boxes+'</div><div class="table-status">'+(t?.done?'Jalokivi löytyi arkusta '+(t.winner+1):'Valitse yksi kolmesta arkusta')+'</div></div>'+
      (!t||t.done?controls('','Uusi kierros'):'')+'<p class="game-message" id="gameMessage" role="status">'+(t?.message||'')+'</p><p class="game-description">Löydä jalokivi ja voita 2,4× panos. Laskennallinen palautus 80 %.</p>';
    if(!t||t.done){$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);treasure={bet:n,winner:rand(3),picked:null,done:false,message:'Valitse arkku!'};renderTreasure();};return;}
    document.querySelectorAll('[data-box]').forEach(button=>button.onclick=()=>{const i=Number(button.dataset.box);t.picked=i;t.done=true;
      if(i===t.winner){const payout=fairPayout(t.bet*2.4);credit(payout);t.message='✦ Löysit jalokiven! Voitit '+fmt(payout)+' krediittiä.';}
      else t.message='Tällä kertaa jalokivi oli toisessa arkussa.';
      renderTreasure();
    });
  }
  const symbols=['✦','◆','●','✚'];
  function renderMemory(){
    const m=memory;
    const view=!m?'<h3>Muistatko tähtien järjestyksen?</h3><p>Symbolit välähtävät yksi kerrallaan. Toista sarja kolmella kierroksella: 3, 4 ja 5 symbolia.</p>':m.phase==='show'?`<div class="memory-sequence"><span class="memory-symbol memory-flash" key="${m.showIndex}">${symbols[m.sequence[m.showIndex]]}</span></div><p>Katso tarkkaan · ${m.showIndex+1}/${m.sequence.length} · kierros ${m.level}/3</p>`:m.phase==='input'?`<h3>Kierros ${m.level}/3</h3><p>Valitse symbolit samassa järjestyksessä · ${m.index}/${m.sequence.length}</p>`:`<h3>${m.won?'Loistavaa muistia!':'Sarja katkesi'}</h3><p>${m.message}</p>`;
    $('#gameContent').innerHTML=`<div class="game-stage">${view}</div>${m&&m.phase==='input'?`<div class="game-controls memory-pad">${symbols.map((s,i)=>`<button class="memory-choice" data-symbol="${i}" aria-label="Valitse ${['tähti','timantti','ympyrä','risti'][i]}">${s}</button>`).join('')}</div>`:m&&(m.phase==='show')?'':controls('','Aloita haaste')}<p class="game-message" id="gameMessage" role="status">${m?.phase==='show'?'Muista symbolit niiden ilmestymisjärjestyksessä.':''}</p><p class="game-description">Koko haasteen läpäisy palauttaa 3× panoksen. Väärä valinta päättää haasteen. Panos veloitetaan alussa.</p>`;
    if(!m||m.phase==='done')$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);memory={bet:n,level:1,index:0,showIndex:0,phase:'show',sequence:[],won:false,message:''};nextMemoryRound();};
    if(m?.phase==='input')document.querySelectorAll('[data-symbol]').forEach(button=>button.onclick=()=>{const choice=Number(button.dataset.symbol);if(choice!==memory.sequence[memory.index]){memory.phase='done';memory.won=false;memory.message=`Oikea sarja oli ${memory.sequence.map(i=>symbols[i]).join(' ')}. Kokeile uudelleen!`;renderMemory();return;}memory.index++;if(memory.index===memory.sequence.length){if(memory.level===3){const payout=memory.bet*3;credit(payout);memory.phase='done';memory.won=true;memory.message=`Läpäisit kolme kierrosta ja voitit ${fmt(payout)} krediittiä!`;renderMemory();}else{memory.level++;nextMemoryRound();}}else renderMemory();});
  }
  function nextMemoryRound(){
    clearTimeout(memoryTimer);memory.sequence=Array.from({length:memory.level+2},()=>rand(4));memory.index=0;memory.showIndex=0;memory.phase='show';renderMemory();
    function advance(){
      if(!memory||memory.phase!=='show'||activeGame!=='memory')return;
      memory.showIndex++;
      if(memory.showIndex===memory.sequence.length){memory.phase='input';renderMemory();return;}
      renderMemory();memoryTimer=setTimeout(advance,850);
    }
    memoryTimer=setTimeout(advance,850);
  }
  const pokerPays = [['Kuningasvärisuora',250],['Värisuora',50],['Neloset',25],['Täyskäsi',9],['Väri',6],['Suora',4],['Kolmoset',3],['Kaksi paria',2],['Jätkäpari tai parempi',1]];
  function pokerResult(hand){
    const ranks=hand.map(c=>c.rank), counts=[...new Set(ranks)].map(r=>ranks.filter(x=>x===r).length).sort((a,b)=>b-a), flush=hand.every(c=>c.suit===hand[0].suit), unique=[...new Set(ranks)].sort((a,b)=>a-b);
    const straight=unique.length===5&&(unique[4]-unique[0]===4||unique.join(',')==='1,10,11,12,13');
    if(flush&&straight&&unique.join(',')==='1,10,11,12,13')return pokerPays[0];
    if(flush&&straight)return pokerPays[1];
    if(counts[0]===4)return pokerPays[2];
    if(counts[0]===3&&counts[1]===2)return pokerPays[3];
    if(flush)return pokerPays[4];
    if(straight)return pokerPays[5];
    if(counts[0]===3)return pokerPays[6];
    if(counts[0]===2&&counts[1]===2)return pokerPays[7];
    if(counts[0]===2){const pair=unique.find(r=>ranks.filter(x=>x===r).length===2);if(pair===1||pair>=11)return pokerPays[8];}
    return ['Ei voittoa',0];
  }
  function renderPoker(){
    const p=poker;
    $('#gameContent').innerHTML='<div class="game-stage card-table poker-stage"><div class="table-label">NOVA VIDEO POKER · JÄTKÄPARI TAI PAREMPI</div><div class="poker-hand">'+(p?p.hand.map((c,i)=>'<button class="hold-card '+(p.held[i]?'held':'')+'" data-hold="'+i+'" '+(p.done?'disabled':'')+'>'+cardMarkup(c)+'<small>'+(p.held[i]?'PIDÄ':'VAIHDA')+'</small></button>').join(''):Array.from({length:5},()=>'<span class="playing-card back">✦</span>').join(''))+'</div><div class="table-status">'+(p?.message||'Valitse panos ja jaa viisi korttia')+'</div></div>'+(p&&!p.done?'<div class="game-controls"><button class="button button-primary" id="drawPoker">Vaihda kortit</button></div>':controls('','Jaa kortit'))+'<div class="poker-paytable">'+pokerPays.map(([name,m])=>'<span>'+name+'</span><strong>'+m+'×</strong>').join('')+'</div><p class="game-message" id="gameMessage" role="status"></p><p class="game-description">Valitse pidettävät kortit ennen yhtä vaihtoa. Voittotaulukon kerroin sisältää panoksen.</p>';
    if(!p||p.done){$('#playButton').onclick=()=>{const n=stake();if(n===null)return;debit(n);shoe=[];poker={bet:n,hand:Array.from({length:5},drawCard),held:[false,false,false,false,false],done:false,message:'Valitse pidettävät kortit ja vaihda loput.'};renderPoker();};return;}
    document.querySelectorAll('[data-hold]').forEach(button=>button.onclick=()=>{const i=Number(button.dataset.hold);p.held[i]=!p.held[i];renderPoker();});
    $('#drawPoker').onclick=()=>{p.hand=p.hand.map((c,i)=>p.held[i]?c:drawCard());const [name,m]=pokerResult(p.hand);const payout=p.bet*m;if(payout)credit(payout);p.done=true;p.message=payout?name+' · voitit '+fmt(payout)+' krediittiä!':'Ei voittokättä tällä kertaa.';renderPoker();};
  }
  function updateLimitStatus(){
    const el=$('#limitStatus');if(!current){el.textContent='Kirjaudu sisään asettaaksesi rajat.';return;}
    const l=account().limits;$('#maxStake').value=l.maxStake;$('#dailyLimit').value=l.dailyLimit;
    el.textContent=(l.dailyLimit?'Tänään panostettu '+fmt(l.spent)+' / '+fmt(l.dailyLimit)+' krediittiä. ':'')+(l.coolOffUntil>Date.now()?'Tauko voimassa '+new Date(l.coolOffUntil).toLocaleString('fi-FI')+' asti.':'Rajat tallennetaan tähän selaimeen.');
  }
  $('#limitsForm').onsubmit=e=>{
    e.preventDefault();if(!current){openAuth();return;}
    const max=Number($('#maxStake').value),daily=Number($('#dailyLimit').value);
    if(!Number.isInteger(max)||max<0||!Number.isInteger(daily)||daily<0){toast('Rajat ovat kokonaisia krediittimääriä tai 0.');return;}
    const l=account().limits;
    if((l.maxStake&&(!max||max>l.maxStake))||(l.dailyLimit&&(!daily||daily>l.dailyLimit))){toast('Voit tiukentaa rajoja heti. Löysääminen onnistuu 24 tunnin kuluttua.');if(!l.changeAllowedAt||Date.now()<l.changeAllowedAt){l.changeAllowedAt||=Date.now()+86400000;save();updateLimitStatus();return;}}
    l.maxStake=max;l.dailyLimit=daily;l.changeAllowedAt=0;save();updateLimitStatus();toast('Pelaamisrajat tallennettu.');
  };
  $('#coolOffButton').onclick=()=>{if(!current){openAuth();return;}account().limits.coolOffUntil=Math.max(account().limits.coolOffUntil,Date.now()+86400000);save();updateLimitStatus();toast('24 tunnin pelitauko aloitettu.');};
  const fixtures={football:{name:'Helsinki United – Turku City',probs:{home:.45,draw:.30,away:.25},labels:{home:'Helsinki United',draw:'Tasapeli',away:'Turku City'}},esports:{name:'Nova Wolves – Pixel Five',probs:{home:.5,away:.5},labels:{home:'Nova Wolves',away:'Pixel Five'}}};
  document.querySelectorAll('[data-bet]').forEach(button=>button.onclick=()=>{const fixture=fixtures[button.dataset.bet],outcome=button.dataset.outcome;selectedBet={fixture,outcome,odds:RTP/fixture.probs[outcome]};$('#betTitle').textContent=fixture.name;$('#betSelection').textContent='Valinta: '+fixture.labels[outcome]+' · kerroin '+selectedBet.odds.toFixed(2).replace('.',',');$('#betMessage').textContent='';$('#betStake').value=20;updateBetPotential();$('#betOverlay').classList.remove('hidden');});
  function updateBetPotential(){if(selectedBet)$('#betPotential').textContent='Mahdollinen palautus: '+fmt(Math.round(Number($('#betStake').value||0)*selectedBet.odds))+' krediittiä';}
  $('#betStake').oninput=updateBetPotential;
  $('#closeBet').onclick=()=>$('#betOverlay').classList.add('hidden');
  $('#betOverlay').onclick=e=>{if(e.target.id==='betOverlay')$('#betOverlay').classList.add('hidden');};
  $('#placeBet').onclick=()=>{if(!selectedBet)return;const n=Number($('#betStake').value);if(!validateStake(n,msg=>$('#betMessage').textContent=msg))return;debit(n);const {fixture,outcome,odds}=selectedBet;const roll=rand(1000000)/1000000;let cursor=0,result='';for(const [key,p] of Object.entries(fixture.probs)){cursor+=p;if(roll<cursor){result=key;break;}}const payout=result===outcome?fairPayout(n*odds):0;if(payout)credit(payout);$('#betMessage').textContent='Tulos: '+fixture.labels[result]+'. '+(payout?'Voitit '+fmt(payout)+' krediittiä.':'Veto ei osunut.');$('#placeBet').disabled=true;setTimeout(()=>$('#placeBet').disabled=false,700);};
  $('#claimBonus').onclick=()=>{if(!current){openAuth();return;}const a=account();if(a.bonusClaimed){toast('Olet jo lunastanut tämän demobonuksen.');return;}a.bonusClaimed=true;a.balance+=200;a.stats.deposited+=200;save();updateHeader();toast('200 leikkikrediitin demobonus lisättiin tilille.');};
  const cookieKey='nova-cookie-choice-v1';let cookieChoice;try{cookieChoice=JSON.parse(localStorage.getItem(cookieKey));}catch{cookieChoice=null;}
  function setCookies(custom){cookieChoice={custom:!!custom};localStorage.setItem(cookieKey,JSON.stringify(cookieChoice));if(!custom)localStorage.removeItem('nova-filter-v1');$('#cookieBanner').classList.add('hidden');$('#cookieOverlay').classList.add('hidden');}
  $('#cookieBanner').classList.toggle('hidden',!!cookieChoice);
  $('#necessaryOnly').onclick=()=>setCookies(false);$('#acceptAll').onclick=()=>setCookies(true);
  function openCookies(){ $('#customizationCookie').checked=!!cookieChoice?.custom;$('#cookieOverlay').classList.remove('hidden'); }
  $('#cookieSettings').onclick=openCookies;$('#openCookiePrefs').onclick=openCookies;
  $('#closeCookiePrefs').onclick=()=>$('#cookieOverlay').classList.add('hidden');
  $('#cookieOverlay').onclick=e=>{if(e.target.id==='cookieOverlay')$('#cookieOverlay').classList.add('hidden');};
  $('#saveCookiePrefs').onclick=()=>setCookies($('#customizationCookie').checked);
  const savedFilter=localStorage.getItem('nova-filter-v1');if(cookieChoice?.custom&&savedFilter)document.querySelector('.filter[data-filter="'+savedFilter+'"]')?.click();
  document.querySelectorAll('.filter').forEach(button=>button.addEventListener('click',()=>{if(cookieChoice?.custom)localStorage.setItem('nova-filter-v1',button.dataset.filter);}));
  updateHeader();
  updateLimitStatus();
})();
