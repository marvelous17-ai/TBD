/* app.js - client-side demo logic for restaurant (Demo Mode by default) */
/* Optional Real Mode uses MetaMask + ethers.js if you enable it and add a contract address */

const DEMO_KEY = 'restaurant_demo_v1';
const DEMO_MODE_KEY = 'restaurant_demo_mode'; // "demo" or "real"
const LOYALTY_CONTRACT_ADDRESS = ''; // optional testnet contract address
const LOYALTY_CONTRACT_ABI_MINT = ["function mintTo(address to) public"];
const ERC721_ABI_BALANCE = ["function balanceOf(address owner) view returns (uint256)"];

let provider = null, signer = null, userAddress = null;

function seedData(){
  if(localStorage.getItem(DEMO_KEY)) return;
  const sample = {
    products: [
      {
        id: 'p1',
        name: 'Ocean Salmon Platter',
        price: 3200,
        // stable placeholder image (regular raster image)
        img: 'https://picsum.photos/1200/800?random=21',
        traceEvents: [
          { who: 'Ocean Farm', note: 'Harvested', time: '2025-06-10' },
          { who: 'CoolChain Ltd', note: 'Cold-chain transport', time: '2025-06-11' },
          { who: 'Kitchen', note: 'Prepared into platter', time: '2025-06-12' }
        ]
      },
      {
        id: 'p2',
        name: 'Farm Fresh Salad',
        price: 1400,
        img: '/images/salad.jpg', // local image
        traceEvents: [
          { who: 'Green Valley', note: 'Picked', time: '2025-06-09' },
          { who: 'Local Processor', note: 'Washed & Packed', time: '2025-06-10' },
          { who: 'Kitchen', note: 'Assembled salad', time: '2025-06-12' }
        ]
      }
    ],
    orders: [],
    loyalty: [], // {id, ownerEmail, ownerWallet, minted:false, perks:[]}
    mockTokenHolders: {}
  };
  // grant a demo VIP to an example identity for easy testing
  sample.mockTokenHolders['demo@example.com'] = true;
  localStorage.setItem(DEMO_KEY, JSON.stringify(sample));
}

function getStore(){ return JSON.parse(localStorage.getItem(DEMO_KEY)); }
function setStore(v){ localStorage.setItem(DEMO_KEY, JSON.stringify(v)); }

function isRealMode(){ return localStorage.getItem(DEMO_MODE_KEY) === 'real'; }
function setModeReal(val){
  localStorage.setItem(DEMO_MODE_KEY, val ? 'real' : 'demo');
  renderCommonUI();
}

/* Wallet (MetaMask) */
async function connectWallet(){
  if(!window.ethereum) return alert('MetaMask not detected. Install MetaMask to test real-mode features.');
  provider = new ethers.providers.Web3Provider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  signer = provider.getSigner();
  userAddress = await signer.getAddress();
  document.querySelectorAll('.wallet-addr').forEach(el => el.innerText = short(userAddress));
  renderCommonUI();
}
function short(a){ if(!a) return ''; return a.slice(0,6)+'...'+a.slice(-4); }

/* Token gate: real on-chain check or demo mock */
async function hasOnChainToken(addressToCheck){
  if(!isRealMode() || !provider || !LOYALTY_CONTRACT_ADDRESS) return false;
  try{
    const c = new ethers.Contract(LOYALTY_CONTRACT_ADDRESS, ERC721_ABI_BALANCE, provider);
    const bal = await c.balanceOf(addressToCheck);
    return bal.gt(0);
  }catch(e){ console.error('Token check err', e); return false; }
}
async function checkTokenGate(identity){
  const store = getStore();
  if(isRealMode() && userAddress){
    return await hasOnChainToken(userAddress);
  }
  return !!(store.mockTokenHolders[identity] || store.mockTokenHolders[userAddress]);
}

/* Loyalty: claim (demo) + optional on-chain mint */
function claimLoyalty(email){
  const store = getStore();
  const id = 'L' + Math.floor(Math.random()*90000 + 10000);
  store.loyalty.push({id, ownerEmail: email || null, ownerWallet: userAddress || null, minted:false, perks:['Free drink on next visit']});
  setStore(store);
  renderLoyaltyPage();
  alert('Loyalty membership issued (demo). You can mint on-chain later in Real Mode.');
}
async function mintLoyaltyOnChain(loyaltyId){
  if(!isRealMode()) return alert('Switch to Real Mode to mint on-chain (demo only).');
  if(!userAddress || !signer) return alert('Connect wallet first.');
  if(!LOYALTY_CONTRACT_ADDRESS) return alert('No loyalty contract address configured in app.js.');
  try{
    const contract = new ethers.Contract(LOYALTY_CONTRACT_ADDRESS, LOYALTY_CONTRACT_ABI_MINT, signer);
    const tx = await contract.mintTo(userAddress);
    alert('Mint transaction sent. TX: ' + tx.hash);
  }catch(e){ console.error(e); alert('Mint failed: ' + (e.message || e)); }
}

/* Checkout (demo signature or simulated) */
async function demoCheckout(cart, contactEmail){
  const store = getStore();
  const orderId = 'O' + Date.now();
  const order = {id: orderId, items: cart, total: cart.reduce((s,i)=>s+i.price,0), email: contactEmail, paid:false};
  if(isRealMode() && signer){
    const message = `Restaurant Demo: Pay order ${orderId} total ${order.total} at ${Date.now()}`;
    try{
      const sig = await signer.signMessage(message);
      order.paid = true;
      order.signature = sig;
      order.paidAt = new Date().toISOString();
    }catch(e){
      console.error(e);
      order.paid = false;
    }
  } else {
    order.paid = true;
    order.paidAt = new Date().toISOString();
    order.signature = 'demo-signed';
  }
  store.orders.push(order);
  setStore(store);
  return order;
}

/* Product passport: SHA-256 */
async function computeHash(obj){
  const json = JSON.stringify(obj);
  const enc = new TextEncoder().encode(json);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function generateProductQR(productId, canvasEl){
  const url = `${location.origin}${location.pathname.replace(/\/[^/]*$/,'')}/passport.html#product=${productId}`;
  if(window.QRCode){
    QRCode.toCanvas(canvasEl, url, {width:180}, err => { if(err) console.error(err); });
  } else {
    canvasEl.innerText = 'QR lib missing';
  }
}

/* Admin */
function adminAuth(){
  const pw = prompt('Admin password (demo):');
  if(pw === 'admin123'){
    location.href = 'admin.html';
  } else alert('Wrong password');
}
function adminSeedAddProduct(){
  const store = getStore();
  const name = prompt('Dish name:','New Special');
  const price = Number(prompt('Price (₦):','1000')) || 1000;
  const id = 'p'+Math.floor(Math.random()*99999);
  store.products.push({id,name,price,img:'https://picsum.photos/1200/800?random=23',traceEvents:[]});
  setStore(store);
  alert('Added product ' + name);
}
function adminAddTrace(){
  const store = getStore();
  const pid = prompt('product id (e.g. p1):');
  const p = store.products.find(x=>x.id===pid);
  if(!p) return alert('product not found');
  const who = prompt('Who (farm/processor):','Supplier');
  const note = prompt('Note:','Checked');
  const time = prompt('Date (YYYY-MM-DD):', (new Date()).toISOString().slice(0,10));
  p.traceEvents.push({who,note,time});
  setStore(store);
  alert('Trace added');
}
function adminGrantVIP(emailOrWallet){
  const store = getStore();
  const id = emailOrWallet || prompt('Email or Wallet to grant VIP:');
  if(!id) return;
  store.mockTokenHolders[id] = true;
  setStore(store);
  alert('Granted VIP to ' + id);
}

/* Rendering helpers */
function renderCommonUI(){
  document.querySelectorAll('.mode-indicator').forEach(el => {
    el.innerText = isRealMode() ? 'Real Mode (MetaMask)' : 'Demo Mode';
  });
  document.querySelectorAll('.wallet-addr').forEach(el => {
    el.innerText = userAddress ? short(userAddress) : 'Not connected';
  });
  const cb = document.getElementById('connectWalletBtn');
  if(cb) cb.innerText = userAddress ? short(userAddress) : 'Connect Wallet';
}

/* Page renders */
function renderIndex(){
  seedData();
  renderCommonUI();
  const c = document.getElementById('featured');
  if(!c) return;
  const store = getStore();
  c.innerHTML = store.products.map(p => `
    <div class="card">
      <img src="${p.img}" alt="${p.name}" style="width:100%;height:160px;object-fit:cover;border-radius:8px;margin-bottom:10px">
      <h3>${p.name}</h3>
      <p class="lead">${p.traceEvents[0].note} • ₦${p.price}</p>
      <div style="display:flex;gap:8px">
        <a class="btn small" href="menu.html">Order</a>
        <button class="btn ghost small" onclick="generateProductQR('${p.id}', document.createElement('canvas'))">QR</button>
      </div>
    </div>
  `).join('');
}

function renderMenu(){
  seedData(); renderCommonUI();
  const list = document.getElementById('menuList');
  if(!list) return;
  const store = getStore();
  list.innerHTML = store.products.map(p => `
    <div class="menu-item">
      <img src="${p.img}" alt="${p.name}"/>
      <div>
        <strong>${p.name}</strong>
        <div style="color:var(--muted);font-size:13px">Fresh • Prep time 15m</div>
      </div>
      <div class="price">₦${p.price}</div>
      <div style="margin-left:12px">
        <button class="btn small" onclick='addToCart("${p.id}")'>Add</button>
      </div>
    </div>
  `).join('');
  loadCartUI();
}

function renderLoyaltyPage(){
  seedData(); renderCommonUI();
  const store = getStore();
  const listEl = document.getElementById('loyaltyList');
  if(!listEl) return;
  listEl.innerHTML = store.loyalty.map(l => `
    <div class="card" style="display:flex;align-items:center;gap:10px">
      <div style="width:64px;height:64px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent-2));color:white;display:flex;align-items:center;justify-content:center;font-weight:600">${l.id}</div>
      <div>
        <div><strong>${l.ownerEmail || l.ownerWallet || 'Unassigned'}</strong></div>
        <div style="color:var(--muted);font-size:13px">${l.perks.join(', ')}</div>
      </div>
      <div style="margin-left:auto">
        <button class="btn small" onclick="mintLoyaltyOnChain('${l.id}')">Mint on-chain</button>
      </div>
    </div>
  `).join('');
}

function renderVIP(){
  seedData(); renderCommonUI();
  const out = document.getElementById('vipContent');
  if(!out) return;
  out.innerHTML = `<div class="card"><h3>Secret Chef's Tasting Menu</h3>
    <p class="lead">Exclusive to token holders. Preview and claim a slot.</p>
    <div style="display:flex;gap:8px"><button class="btn" onclick="attemptVIPAccess()">Check Access</button></div>
  </div>`;
}

async function attemptVIPAccess(){
  const id = prompt('Enter your email for demo check, or click OK to use connected wallet.');
  const has = await checkTokenGate(id || undefined);
  if(has) alert('Access Granted — here is the VIP link: https://demo/chef-tasting (demo).');
  else alert('Access Denied. You do not hold the VIP token (demo). You can request VIP from admin.');
}

/* Cart system */
function getCart(){ return JSON.parse(localStorage.getItem('demo_cart')||'[]'); }
function saveCart(c){ localStorage.setItem('demo_cart', JSON.stringify(c)); }
function addToCart(pid){
  const store = getStore();
  const p = store.products.find(x=>x.id===pid);
  if(!p) return alert('Item not found');
  const c = getCart(); c.push({id:p.id,name:p.name,price:p.price}); saveCart(c);
  alert(p.name + ' added to cart');
  loadCartUI();
}
function loadCartUI(){
  const c = getCart();
  const el = document.getElementById('cartArea');
  if(!el) return;
  const total = c.reduce((s,i)=>s+i.price,0);
  el.innerHTML = `<div class="card"><h3>Cart</h3>
    <div style="color:var(--muted);margin-bottom:8px">${c.length} items</div>
    <div style="margin-bottom:12px"><strong>₦${total}</strong></div>
    <div style="display:flex;gap:8px"><button class="btn" onclick="checkoutPrompt()">Checkout</button><button class="btn ghost" onclick="saveCart([]);loadCartUI()">Clear</button></div>
  </div>`;
}
async function checkoutPrompt(){
  const c = getCart();
  if(c.length===0) return alert('Cart empty');
  const email = prompt('Provide contact email for order:');
  if(!email) return alert('Email required');
  const order = await demoCheckout(c, email);
  alert('Order placed. Paid: ' + order.paid + (order.signature ? '\nSignature: '+order.signature.slice(0,20)+'...' : ''));
  saveCart([]);
  loadCartUI();
}

/* Passport render */
async function renderPassport(){
  seedData(); renderCommonUI();
  const store = getStore();
  const hashArea = document.getElementById('passportHash');
  const canvas = document.getElementById('passportQR');
  const productId = (location.hash.match(/product=([^&]+)/)||[])[1] || store.products[0].id;
  const p = store.products.find(x=>x.id===productId);
  if(!p) return;
  document.getElementById('passportTitle').innerText = p.name;
  document.getElementById('passportList').innerHTML = p.traceEvents.map(e=>`<div style="padding:8px;border-radius:8px;margin-bottom:8px;background:var(--glass)"><strong>${e.who}</strong> — ${e.note} <div style="color:var(--muted);font-size:13px">${e.time}</div></div>`).join('');
  const hash = await computeHash(p.traceEvents);
  if(hashArea) hashArea.innerText = hash;
  if(canvas) generateProductQR(p.id, canvas);
}

/* On DOM load */
document.addEventListener('DOMContentLoaded', ()=> {
  seedData();
  renderCommonUI();
  const cb = document.getElementById('connectWalletBtn');
  if(cb) cb.onclick = connectWallet;
  const modeToggle = document.getElementById('modeToggle');
  if(modeToggle) modeToggle.onclick = ()=>{ setModeReal(!isRealMode()); };

  if(document.getElementById('featured')) renderIndex();
  if(document.getElementById('menuList')) renderMenu();
  if(document.getElementById('loyaltyList')) renderLoyaltyPage();
  if(document.getElementById('vipContent')) renderVIP();
  if(document.getElementById('passportTitle')) renderPassport();
  loadCartUI();
});
