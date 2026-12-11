// ===== KONFIGURASI FIREBASE =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, doc, onSnapshot, query, orderBy, limit,
  addDoc, updateDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDiWv60Z84IuJsxj1fZDOUGH6zZ99MqALM",
  authDomain: "kipli-bakery-1d314.firebaseapp.com",
  projectId: "kipli-bakery-1d314",
  storageBucket: "kipli-bakery-1d314.firebasestorage.app",
  messagingSenderId: "71921196253",
  appId: "1:71921196253:web:43e67242164ecaccbf4f34",
  measurementId: "G-LHLKK6WFHV"
};

const db = getFirestore(initializeApp(firebaseConfig));

// ===== FUNGSI BANTU =====
const $ = s => document.querySelector(s);
const rupiah = n => "Rp" + Number(n || 0).toLocaleString("id-ID");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const EMOJI = { Roti: "🍞", Kue: "🍰", Pastry: "🥐" };
const jamStr = ts => ts?.toDate().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) ?? "";

// Gambar menu: emoji kategori sebagai cadangan, foto menimpa kalau ada dan valid
const gambar = (p, kelas = "") => `<div class="gambar ${kelas}"><span>${EMOJI[p.kategori] || "🍞"}</span>${
  p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy" onerror="this.remove()">` : ""}</div>`;

// Baca dokumen produk dengan toleran: huruf besar/kecil dan spasi pada nama field diabaikan,
// dan beberapa nama alternatif (name, price, category, gambar) ikut dikenali.
function normalisasi(d) {
  const n = {};
  for (const [k, v] of Object.entries(d.data())) n[k.trim().toLowerCase()] = v;
  const ambil = (...kunci) => kunci.map(k => n[k]).find(v => v !== undefined && v !== null && v !== "");
  return {
    id: d.id,
    nama: ambil("nama", "name", "nama produk", "nama_produk", "nama menu", "produk", "menu", "title"),
    kategori: ambil("kategori", "category", "jenis"),
    harga: Number(ambil("harga", "price") ?? 0),
    foto: ambil("foto", "gambar", "image", "img", "photo") ?? ""
  };
}

// Tampilkan status saat data belum datang, supaya halaman tidak terlihat "kosong" tanpa penjelasan
function pantauMuat(el, sudahDiterima) {
  el.innerHTML = `<p class="empty">Ngemot menu…</p>`;
  setTimeout(() => {
    if (!sudahDiterima()) el.innerHTML = `<p class="empty">Menu belum termuat. Cek: Firestore Database sudah dibuat, rules mengizinkan baca, web dibuka lewat server (bukan file://), dan lihat pesan error di Console browser (F12).</p>`;
  }, 8000);
}

// Menu awal: diisi otomatis satu kali kalau koleksi "produk" masih kosong.
// Untuk mengubah menu, edit langsung di Firebase Console > Firestore Database > produk
// (field: nama, kategori [Roti/Kue/Pastry], harga, foto).
async function isiMenuAwal() {
  const contoh = [
    ["Roti Tawar", "Roti", 15000], ["Roti Cokelat", "Roti", 6000],
    ["Roti Keju", "Roti", 7000], ["Brownies Kukus", "Kue", 25000],
    ["Bolu Pandan", "Kue", 20000], ["Kue Lapis", "Kue", 3500],
    ["Kue Nagasari", "Kue", 4000], ["Croissant", "Pastry", 14000],
    ["Donat Gula", "Pastry", 5000], ["Entho Cotot", "Pastry", 5000]
  ];
  const batch = writeBatch(db);
  contoh.forEach(([nama, kategori, harga]) =>
    batch.set(doc(collection(db, "produk")), { nama, kategori, harga, foto: "" }));
  await batch.commit();
}

// ===== HALAMAN MENU (index.html): pelanggan memesan =====
function initMenu() {
  let data = [], cart = {}, diterima = false, sudahIsi = false;
  pantauMuat($("#grid"), () => diterima);

  onSnapshot(collection(db, "produk"), snap => {
    diterima = true;
    if (snap.empty && !snap.metadata.fromCache && !sudahIsi) { sudahIsi = true; isiMenuAwal(); }
    data = snap.docs.map(normalisasi)
      .sort((a, b) => String(a.nama ?? "").localeCompare(String(b.nama ?? "")));
    Object.keys(cart).forEach(id => { if (!data.find(p => p.id === id)) delete cart[id]; });
    renderMenu(); renderCart();
  }, err => {
    $("#grid").innerHTML = `<p class="empty">Gagal ngemot menu: ${esc(err.message)}</p>`;
  });

  function renderMenu() {
    $("#grid").innerHTML = data.map(p => `
      <article class="menu-kartu">
        ${gambar(p)}
        <div class="isi">
          <h3>${esc(p.nama || "(tanpa nama)")}</h3>
          <p class="harga">${rupiah(p.harga)}</p>
          <button class="btn-hijau" data-add="${p.id}">+ Pesen</button>
        </div>
      </article>`).join("") || `<p class="empty">Dereng wonten menu.</p>`;
  }

  const hitungTotal = () => Object.entries(cart).reduce((s, [id, q]) =>
    s + q * (data.find(p => p.id === id)?.harga || 0), 0);

  // Bar ringkasan di HP: muncul saat keranjang berisi dan keranjang belum terlihat di layar
  let keranjangTerlihat = false;
  function updateBar() {
    const n = Object.values(cart).reduce((a, b) => a + b, 0);
    $("#barJumlah").textContent = n + " item";
    $("#barTotal").textContent = rupiah(hitungTotal());
    $("#bar").hidden = !n || keranjangTerlihat;
  }
  new IntersectionObserver(([e]) => { keranjangTerlihat = e.isIntersecting; updateBar(); })
    .observe($("#keranjang"));

  function renderCart() {
    const ids = Object.keys(cart);
    $("#isi").innerHTML = ids.map(id => {
      const p = data.find(x => x.id === id);
      return `<div class="baris">
        <div><b>${esc(p.nama)}</b><span class="meta">${rupiah(p.harga * cart[id])}</span></div>
        <div class="qty">
          <button class="mini" data-min="${id}" aria-label="Kurangi ${esc(p.nama)}">−</button>
          <input type="number" min="1" max="99" value="${cart[id]}" data-q="${id}" aria-label="Jumlah ${esc(p.nama)}">
          <button class="mini" data-plus="${id}" aria-label="Tambah ${esc(p.nama)}">+</button>
        </div>
      </div>`;
    }).join("") || `<p class="empty">Dereng wonten pesanan.</p>`;
    $("#total").textContent = rupiah(hitungTotal());
    $("#btnPesan").disabled = !ids.length;
    updateBar();
  }

  function ubah(id, d) {
    cart[id] = (cart[id] || 0) + d;
    if (cart[id] <= 0) delete cart[id];
    if (cart[id] > 99) cart[id] = 99;
    renderCart();
  }

  $("#grid").addEventListener("click", e => { if (e.target.dataset.add) ubah(e.target.dataset.add, 1); });
  $("#isi").addEventListener("click", e => {
    if (e.target.dataset.plus) ubah(e.target.dataset.plus, 1);
    if (e.target.dataset.min) ubah(e.target.dataset.min, -1);
  });
  // ketik jumlah langsung (berlaku setelah selesai mengetik)
  $("#isi").addEventListener("change", e => {
    const id = e.target.dataset.q; if (!id) return;
    const n = Math.floor(Number(e.target.value));
    if (n > 0) cart[id] = Math.min(n, 99); else delete cart[id];
    renderCart();
  });

  $("#btnPesan").addEventListener("click", async () => {
    const st = $("#status"), nama = $("#pelanggan").value.trim();
    st.className = "status";
    if (!nama) {
      st.classList.add("err"); st.textContent = "Tulis asmane njenengan riyen.";
      $("#pelanggan").focus(); return;
    }
    const items = Object.entries(cart).map(([id, qty]) => {
      const p = data.find(x => x.id === id);
      return { id, nama: p.nama, harga: p.harga, qty, subtotal: p.harga * qty };
    });
    const total = hitungTotal();
    $("#btnPesan").disabled = true; st.textContent = "Ngirim pesenan…";
    try {
      const ref = await addDoc(collection(db, "pesenan"),
        { pelanggan: nama, items, total, status: "Ngentosi", waktu: serverTimestamp() });
      st.textContent = `Pesenan sampun dugi. Kode #${ref.id.slice(-4).toUpperCase()}. Sebutaken asmane njenengan teng kasir kagem mbayar.`;
      cart = {}; renderCart();
    } catch (err) {
      st.classList.add("err"); st.textContent = "Pesenan dereng saget dikirim: " + err.message;
      renderCart();
    }
  });
}

// ===== HALAMAN KASIR (kasir.html): terima pesanan dan bayar =====
function initKasir() {
  let pesanan = [];

  // --- pesanan masuk ---
  onSnapshot(query(collection(db, "pesenan"), orderBy("waktu", "desc"), limit(30)), snap => {
    pesanan = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.status === "Ngentosi");
    renderPesanan();
  }, err => {
    $("#pesanan").innerHTML = `<p class="empty">Dereng saget ngemot pesenan: ${esc(err.message)}</p>`;
  });

  function renderPesanan() {
    $("#jumlah").hidden = !pesanan.length;
    $("#jumlah").textContent = pesanan.length;
    $("#pesanan").innerHTML = pesanan.map(o => {
      return `<article class="kartu pesanan" data-id="${o.id}">
        <div class="head-row"><h3>${esc(o.pelanggan)}</h3><span class="kode">#${o.id.slice(-4).toUpperCase()}</span></div>
        <span class="meta">${jamStr(o.waktu)}</span>
        <ul class="rincian">${o.items.map(i =>
          `<li><span>${esc(i.nama)} x${i.qty}</span><span>${rupiah(i.subtotal)}</span></li>`).join("")}</ul>
        <div class="total"><span>Total</span><b>${rupiah(o.total)}</b></div>
        <div class="row">
          <button class="mini bahaya" data-batal="${o.id}">Batalaken</button>
          <button class="btn-hijau" data-pay="${o.id}">Mbayar</button>
        </div>
      </article>`;
    }).join("") || `<p class="empty">Dereng wonten pesanan seng mlebet.</p>`;
  }

  $("#pesanan").addEventListener("click", async e => {
    const st = $("#status"); st.className = "status"; st.textContent = "";
    const idPay = e.target.dataset.pay, idBatal = e.target.dataset.batal;
    if (idBatal && confirm("Batalaken pesenan niki?")) {
      await updateDoc(doc(db, "pesenan", idBatal), { status: "batal" });
    }
    if (idPay) {
      const o = pesanan.find(x => x.id === idPay);
      e.target.disabled = true;
      try {
        const batch = writeBatch(db);
        batch.set(doc(collection(db, "transaksi")), {
          waktu: serverTimestamp(), pelanggan: o.pelanggan, items: o.items,
          total: o.total, pesananId: idPay
        });
        batch.update(doc(db, "pesenan", idPay), { status: "mpun lunas" });
        await batch.commit();
        st.textContent = `Pesenan ${o.pelanggan} mpun lunas (${rupiah(o.total)}).`;
      } catch (err) {
        st.classList.add("err"); st.textContent = "Pembayaran mboten saget: " + err.message;
        e.target.disabled = false;
      }
    }
  });

  // --- riwayat transaksi ---
  onSnapshot(query(collection(db, "transaksi"), orderBy("waktu", "desc"), limit(8)), snap => {
    $("#riwayat").innerHTML = snap.docs.map(d => {
      const t = d.data();
      const ringkas = t.items.map(i => `${esc(i.nama)} x${i.qty}`).join(", ");
      return `<li><span>${jamStr(t.waktu) || "…"}, ${esc(t.pelanggan || "-")}: ${ringkas}</span><b>${rupiah(t.total)}</b></li>`;
    }).join("") || `<li class="empty">Dereng wonten transaksi.</li>`;
  });
}

// ===== JALANKAN SESUAI HALAMAN =====
if ($("#grid")) initMenu();
if ($("#pesanan")) initKasir();