/**
 * ============================================================================
 * SIRESO SPA CONTROLLER — Zero-Delay Menu & Data Interaction
 * ============================================================================
 */
(function () {
  const STATE = {
    activeSection: 'ringkasan',
    tahun: '2027',
    rentang: 'ALL',
    boot: null,
    saFilter: 'ALL',
    masterTab: 'karcis',
    charts: {
      movement: null,
      donut: null,
      opd: null
    }
  };

  const SECTION_TITLES = {
    'ringkasan': 'Dasbor',
    'persediaan': 'Persediaan & Kartu Stok',
    'saldo-awal': 'Saldo Awal & Buka Buku',
    'barang-masuk': 'Barang Masuk',
    'permintaan': 'Permintaan (SPBB)',
    'penyerahan': 'Penyerahan (BPPBBS/K)',
    'pengembalian': 'Pengembalian / Retur',
    'monitoring-opd': 'Monitoring OPD',
    'setoran': 'Setoran Susulan',
    'opname': 'Opname & Tutup Periode',
    'laporan': 'Laporan & Ekspor',
    'master': 'Master Tarif, OPD & Pejabat',
    'pengaturan': 'Pengaturan, Keamanan & Migrasi'
  };

  // ==========================================================================
  // HELPERS
  // ==========================================================================
  const $ = id => document.getElementById(id);

  function fmtRp(n) {
    const val = Number(n) || 0;
    return 'Rp' + Math.round(val).toLocaleString('id-ID');
  }

  function fmtNum(n) {
    return (Number(n) || 0).toLocaleString('id-ID');
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  function padLeft(n, width) {
    const s = String(n);
    return s.length >= width ? s : '0'.repeat(width - s.length) + s;
  }

  function serialToInt(s) {
    const c = String(s || '').replace(/\D/g, '');
    return c ? parseInt(c, 10) : 0;
  }

  function showToast(msg, isError) {
    const wrap = $('toastWrap');
    const div = document.createElement('div');
    div.className = 'sireso-toast' + (isError ? ' error' : '');
    div.innerHTML = `<i class="bi ${isError ? 'bi-exclamation-octagon text-danger' : 'bi-check-circle-fill text-success'}" style="font-size:16px;"></i><span>${esc(msg)}</span>`;
    wrap.appendChild(div);
    setTimeout(() => div.remove(), 4200);
  }

  function setBusy(show, text) {
    $('loadingText').textContent = text || 'Menyinkronkan data...';
    $('loadingOverlay').classList.toggle('d-none', !show);
  }

  function setTopProgress(show) {
    $('topProgressBar').classList.toggle('d-none', !show);
  }

  function getCategoryStyle(kelompok) {
    const k = String(kelompok || '').toLowerCase();
    if (k.includes('pasar')) return { cls: 'cat-pasar', icon: 'bi-shop', color: '#EAB308' };
    if (k.includes('khusus')) return { cls: 'cat-parkir-khusus', icon: 'bi-car-front', color: '#3B82F6' };
    if (k.includes('tepi')) return { cls: 'cat-parkir-tepi', icon: 'bi-signpost-split', color: '#10B981' };
    if (k.includes('wisata')) return { cls: 'cat-wisata', icon: 'bi-tree', color: '#8B5CF6' };
    return { cls: 'cat-kebersihan', icon: 'bi-recycle', color: '#0D8A5A' };
  }

  // ==========================================================================
  // THEME & NAVIGATION (0 ms instant switch)
  // ==========================================================================
  function initTheme() {
    const saved = localStorage.getItem('sireso_theme') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    $('themeIcon').className = saved === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars';
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('sireso_theme', next);
    $('themeIcon').className = next === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars';
    if (STATE.boot) renderDashboardCharts();
  }

  function navigateTo(sectionId) {
    if (!$('sec-' + sectionId)) return;
    STATE.activeSection = sectionId;
    document.querySelectorAll('.app-section').forEach(el => el.classList.add('d-none'));
    $('sec-' + sectionId).classList.remove('d-none');

    document.querySelectorAll('.sidebar-link').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.section === sectionId);
    });
    $('topbarBreadcrumb').textContent = SECTION_TITLES[sectionId] || sectionId;

    // Tutup drawer mobile jika terbuka
    $('appSidebar').classList.remove('open');
    $('sidebarBackdrop').classList.remove('show');

    // Render ulang chart jika masuk ke monitoring-opd agar ukuran canvas presisi
    if (sectionId === 'monitoring-opd' && STATE.boot) {
      requestAnimationFrame(() => renderOpdChart());
    }
    if (sectionId === 'ringkasan' && STATE.boot) {
      requestAnimationFrame(() => renderDashboardCharts());
    }
  }

  // ==========================================================================
  // AUTH GATE & BOOTSTRAP
  // ==========================================================================
  async function initAuthGate() {
    if (!SiresoAPI.isConfigured()) {
      $('endpointWarningBox').classList.remove('d-none');
    }

    if (SiresoAPI.getToken()) {
      showAppShell();
      await loadBootstrap(false);
      return;
    }

    $('authGate').classList.remove('d-none');
    $('appShell').classList.add('d-none');

    // Cek apakah Google OAuth Client ID tersedia di Script Properties
    const authCfg = await SiresoAPI.getAuthConfig();
    if (authCfg && authCfg.hasGoogleAuth && authCfg.googleClientId && window.google && window.google.accounts) {
      $('googleSignInWrap').classList.remove('d-none');
      window.google.accounts.id.initialize({
        client_id: authCfg.googleClientId,
        callback: handleGoogleCredential
      });
      window.google.accounts.id.renderButton($('googleBtnContainer'), {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'signin_with'
      });
    }
  }

  async function handleGoogleCredential(response) {
    setBusy(true, 'Memverifikasi akun Google...');
    try {
      const res = await SiresoAPI.call('auth.loginGoogle', { idToken: response.credential });
      if (!res.success) {
        $('authAlertText').textContent = res.message;
        $('authAlertBox').classList.remove('d-none');
        return;
      }
      SiresoAPI.setSession(res.data.token, res.data.user);
      $('authAlertBox').classList.add('d-none');
      showAppShell();
      await loadBootstrap(true);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  }

  function showAppShell() {
    $('authGate').classList.add('d-none');
    $('appShell').classList.remove('d-none');
    const u = SiresoAPI.getUser();
    if (u && u.email) {
      $('topUserSub').textContent = u.email;
    }
  }

  /**
   * Memuat data via SWR (render cache lokal instan, lalu refresh background dari server).
   */
  async function loadBootstrap(forceNetwork) {
    const swr = SiresoAPI.getSwr(STATE.tahun, STATE.rentang);
    if (swr && swr.data && !forceNetwork) {
      STATE.boot = swr.data;
      renderAllViews();
      $('syncLatencyText').textContent = 'Instan (SWR)';
    }

    setTopProgress(true);
    if (!swr || forceNetwork) setBusy(!swr, 'Memuat data SIRESO...');
    try {
      const res = await SiresoAPI.call('boot', { tahun: STATE.tahun, rentang: STATE.rentang }, { force: forceNetwork });
      if (!res.success) {
        if (res.data && res.data.code === 'UNAUTHORIZED') return;
        showToast(res.message || 'Gagal memuat data.', true);
        return;
      }
      STATE.boot = res.data;
      SiresoAPI.setSwr(STATE.tahun, STATE.rentang, res.data);
      $('syncLatencyText').textContent = (res.cached ? 'CacheX · ' : 'Sheets · ') + (res.ms || 0) + ' ms';
      renderAllViews();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setTopProgress(false);
      setBusy(false);
    }
  }

  // ==========================================================================
  // RENDER ALL SECTIONS (DARI STATE MEMORI)
  // ==========================================================================
  function renderAllViews() {
    const d = STATE.boot;
    if (!d) return;

    // Header & Notifikasi
    const cfg = d.config || {};
    $('sidebarBrandTitle').textContent = cfg.APP_NAME || 'SI-RESO';
    $('sidebarBrandSub').textContent = cfg.APP_SUBTITLE || 'BAPENDA SIDRAP';
    $('topUserName').textContent = cfg.BENDAHARA_NAMA || 'Bendahara Barang';

    $('navSaldoAwalBadge').textContent = d.kpi.unconfirmedJenis;
    $('navSaldoAwalBadge').classList.toggle('d-none', d.kpi.unconfirmedJenis === 0);
    $('navSpbbBadge').textContent = d.notifikasi.spbbTerbuka;
    $('navSpbbBadge').classList.toggle('d-none', d.notifikasi.spbbTerbuka === 0);

    const hasAlerts = d.notifikasi.saldoAwalBelum > 0 || d.notifikasi.spbbTerbuka > 0 || d.notifikasi.setoranBelumLengkap > 0;
    $('notifDot').classList.toggle('d-none', !hasAlerts);
    $('notifDropdownBody').innerHTML = `
      <div class="p-2 rounded-3" style="background:var(--bg-subtle);">Saldo awal belum konfirmasi: <strong>${d.notifikasi.saldoAwalBelum} jenis</strong></div>
      <div class="p-2 rounded-3" style="background:var(--bg-subtle);">SPBB menunggu penyerahan: <strong>${d.notifikasi.spbbTerbuka} dokumen</strong></div>
      <div class="p-2 rounded-3" style="background:var(--bg-subtle);">Penyerahan belum ada data setor: <strong>${d.notifikasi.setoranBelumLengkap} bukti</strong></div>
    `;

    renderDashboard();
    renderPersediaan();
    renderSaldoAwal();
    renderBarangMasuk();
    renderPermintaan();
    renderPenyerahan();
    renderRetur();
    renderMonitoringOpd();
    renderSetoran();
    renderOpname();
    renderLaporanSelects();
    renderMaster();
    renderPengaturan();
  }

  // --------------------------------------------------------------------------
  // 1. DASHBOARD
  // --------------------------------------------------------------------------
  function renderDashboard() {
    const d = STATE.boot;
    $('dashSubtitle').textContent = `Buku ${d.tahun} · ${d.kpi.confirmedJenis} dari ${d.kpi.totalJenis} saldo awal dikonfirmasi`;
    $('kpiSaldoAwalBlok').innerHTML = `${fmtNum(d.kpi.saldoAwalBlok)} <span>blok</span>`;
    $('kpiSaldoAwalNilai').textContent = fmtRp(d.kpi.saldoAwalNilai);
    $('kpiMasukBlok').innerHTML = `${fmtNum(d.kpi.masukBlok)} <span>blok</span>`;
    $('kpiMasukNilai').textContent = fmtRp(d.kpi.masukNilai);
    $('kpiKeluarBlok').innerHTML = `${fmtNum(d.kpi.keluarBlok)} <span>blok</span>`;
    $('kpiKeluarNilai').textContent = fmtRp(d.kpi.keluarNilai);
    $('kpiSaldoAkhirBlok').innerHTML = `${fmtNum(d.kpi.saldoAkhirBlok)} <span>blok</span>`;
    $('kpiSaldoAkhirNilai').textContent = fmtRp(d.kpi.saldoAkhirNilai);

    // Insight strip
    const stokKosong = d.inventory.filter(i => i.saldo_akhir_blok === 0).length;
    $('smartInsightText').innerHTML =
      `Buku <strong>${d.tahun}</strong> memiliki total saldo akhir <strong>${fmtNum(d.kpi.saldoAkhirBlok)} blok</strong> (${fmtRp(d.kpi.saldoAkhirNilai)}). ` +
      `Terdapat <strong>${d.notifikasi.saldoAwalBelum} jenis</strong> saldo awal belum dikonfirmasi, <strong>${d.notifikasi.spbbTerbuka} SPBB</strong> terbuka, dan <strong>${stokKosong} jenis</strong> bersaldo 0 blok.`;

    renderDashboardCharts();
    renderDashInventoryTable();
  }

  function renderDashboardCharts() {
    const d = STATE.boot;
    if (!d) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#B2CFC4' : '#475C55';
    const gridColor = isDark ? 'rgba(167,243,208,0.08)' : 'rgba(6,78,59,0.07)';

    // Bar Chart: Top 6 jenis karcis
    const top6 = d.inventory.slice(0, 6);
    const labels = top6.map(i => i.nama_karcis.replace('Pelataran pasar A/B/C/D', 'Pelataran').replace('roda ', 'R'));
    const mode = $('chartMoveMode').value;
    const datasets = [];
    if (mode === 'BOTH' || mode === 'IN') {
      datasets.push({
        label: 'Barang masuk',
        data: top6.map(i => i.masuk_blok),
        backgroundColor: '#0D8A5A',
        borderRadius: 6,
        barPercentage: 0.65
      });
    }
    if (mode === 'BOTH' || mode === 'OUT') {
      datasets.push({
        label: 'Barang keluar',
        data: top6.map(i => i.keluar_bersih_blok),
        backgroundColor: '#EAB308',
        borderRadius: 6,
        barPercentage: 0.65
      });
    }

    if (STATE.charts.movement) STATE.charts.movement.destroy();
    STATE.charts.movement = new Chart($('stockMovementChart'), {
      type: 'bar',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: textColor, font: { size: 11, weight: '600' } } },
          y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, precision: 0 } }
        }
      }
    });

    // Donut Chart: Komposisi Persediaan per Kelompok
    const groups = [
      { key: 'Pasar', color: '#EAB308' },
      { key: 'Parkir khusus', color: '#3B82F6' },
      { key: 'Parkir tepi jalan', color: '#10B981' },
      { key: 'Wisata', color: '#8B5CF6' },
      { key: 'Kebersihan', color: '#0D8A5A' }
    ];
    const counts = groups.map(g => d.kelompokBreakdown[g.key] || 0);
    const totalAll = counts.reduce((a, b) => a + b, 0);
    $('donutTotalNum').textContent = fmtNum(totalAll);

    $('donutLegendList').innerHTML = groups.map((g, idx) => `
      <div class="donut-legend-row">
        <span><span class="legend-dot" style="background:${g.color};"></span>${g.key}</span>
        <span class="donut-legend-val">${fmtNum(counts[idx])}</span>
      </div>
    `).join('');

    if (STATE.charts.donut) STATE.charts.donut.destroy();
    STATE.charts.donut = new Chart($('compositionDonutChart'), {
      type: 'doughnut',
      data: {
        labels: groups.map(g => g.key),
        datasets: [{
          data: totalAll > 0 ? counts : [1],
          backgroundColor: totalAll > 0 ? groups.map(g => g.color) : [isDark ? '#1C352C' : '#E2ECE8'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: { enabled: totalAll > 0 }
        }
      }
    });
  }

  function renderDashInventoryTable() {
    const q = ($('dashSearchInput').value || '').trim().toLowerCase();
    const grp = $('dashKelompokFilter').value;
    const rows = STATE.boot.inventory.filter(it => {
      const okGrp = grp === 'ALL' || it.kelompok === grp;
      const okQ = !q || it.nama_karcis.toLowerCase().includes(q) || it.kode_benda.toLowerCase().includes(q) || it.kelompok.toLowerCase().includes(q);
      return okGrp && okQ;
    });

    $('dashTableCount').textContent = rows.length;
    $('dashInventoryTbody').innerHTML = rows.map(it => {
      const cat = getCategoryStyle(it.kelompok);
      return `
        <tr style="cursor:pointer;" onclick="window.openKartuStokDrawer('${esc(it.kode_benda)}')">
          <td>
            <div class="item-cell">
              <div class="cat-icon ${cat.cls}"><i class="bi ${cat.icon}"></i></div>
              <div>
                <div class="item-name">${esc(it.nama_karcis)}</div>
                <div class="item-meta">${esc(it.kode_benda)} · ${esc(it.kelompok)} · ${fmtRp(it.tarif_per_lembar)}</div>
              </div>
            </div>
          </td>
          <td class="text-end">${fmtNum(it.saldo_awal_blok)}</td>
          <td class="text-end num-masuk">${fmtNum(it.masuk_blok)}</td>
          <td class="text-end num-keluar">${fmtNum(it.keluar_bersih_blok)}</td>
          <td class="text-end num-bold">${fmtNum(it.saldo_akhir_blok)}</td>
          <td class="text-end num-bold">${fmtRp(it.saldo_akhir_nilai)}</td>
          <td class="text-end text-muted"><i class="bi bi-chevron-right"></i></td>
        </tr>
      `;
    }).join('') || `<tr><td colspan="7" class="text-center text-muted py-4">Tidak ada benda berharga yang cocok.</td></tr>`;
  }

  // --------------------------------------------------------------------------
  // 2. PERSEDIAAN & KARTU STOK DRAWER
  // --------------------------------------------------------------------------
  function renderPersediaan() {
    const q = ($('persediaanSearchInput').value || '').trim().toLowerCase();
    const grp = $('persediaanKelompokFilter').value;
    const rows = STATE.boot.inventory.filter(it => {
      const okGrp = grp === 'ALL' || it.kelompok === grp;
      const okQ = !q || it.nama_karcis.toLowerCase().includes(q) || it.kode_benda.toLowerCase().includes(q);
      return okGrp && okQ;
    });

    $('persediaanTbody').innerHTML = rows.map(it => {
      const cat = getCategoryStyle(it.kelompok);
      const badge = it.saldo_awal_konfirmasi === 'Terkonfirmasi'
        ? '<span class="status-pill status-ok">Terkonfirmasi</span>'
        : '<span class="status-pill status-warn">Belum</span>';
      return `
        <tr>
          <td>
            <div class="item-cell">
              <div class="cat-icon ${cat.cls}"><i class="bi ${cat.icon}"></i></div>
              <div>
                <div class="item-name">${esc(it.nama_karcis)}</div>
                <div class="item-meta">${esc(it.kode_benda)} · ${it.isi_per_blok} lbr/blok</div>
              </div>
            </div>
          </td>
          <td>${esc(it.kelompok)}</td>
          <td class="text-end">${fmtRp(it.tarif_per_lembar)}</td>
          <td><span class="mono-serial">${esc(it.seri_tertinggi_terakhir)}</span></td>
          <td class="text-end num-bold">${fmtNum(it.saldo_akhir_blok)} blok</td>
          <td class="text-end num-bold">${fmtRp(it.saldo_akhir_nilai)}</td>
          <td>${badge}</td>
          <td class="text-end">
            <button class="btn-soft btn-sm" onclick="window.openKartuStokDrawer('${esc(it.kode_benda)}')">
              <i class="bi bi-card-list"></i> Kartu Stok
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  window.openKartuStokDrawer = function (kodeBenda) {
    const d = STATE.boot;
    const item = d.inventory.find(i => i.kode_benda === kodeBenda);
    if (!item) return;

    $('drawerKarcisTitle').textContent = `${item.kode_benda} · ${item.nama_karcis}`;
    $('drawerKarcisSub').textContent = `${item.kelompok} · Tarif ${fmtRp(item.tarif_per_lembar)}/lembar`;
    $('drawerSummaryPills').innerHTML = `
      <span class="status-pill status-ok">Saldo: ${fmtNum(item.saldo_akhir_blok)} blok</span>
      <span class="status-pill status-info">Seri Tertinggi: ${esc(item.seri_tertinggi_terakhir)}</span>
      <span class="status-pill status-muted">Nilai: ${fmtRp(item.saldo_akhir_nilai)}</span>
    `;

    const ledger = buildKartuStokLedger(kodeBenda);
    $('drawerLedgerTbody').innerHTML = ledger.map(row => `
      <tr>
        <td>
          <div class="fw-bold">${esc(row.tanggal)}</div>
          <div class="item-meta">${esc(row.bukti)}</div>
        </td>
        <td><span class="status-pill ${row.badgeCls}">${esc(row.jenis)}</span></td>
        <td><span class="mono-serial">${esc(row.seri)}</span></td>
        <td class="text-end num-masuk">${row.masuk > 0 ? '+' + fmtNum(row.masuk) : '-'}</td>
        <td class="text-end num-keluar">${row.keluar > 0 ? '-' + fmtNum(row.keluar) : '-'}</td>
      </tr>
    `).join('') || '<tr><td colspan="5" class="text-center text-muted py-4">Belum ada mutasi transaksi.</td></tr>';

    $('drawerPrintBtn').onclick = () => previewKartuStok(kodeBenda);
    bootstrap.Offcanvas.getOrCreateInstance($('kartuStokDrawer')).show();
  };

  function buildKartuStokLedger(kodeBenda) {
    const d = STATE.boot;
    const rows = [];
    d.saldoAwalList.filter(r => r.kode_benda === kodeBenda && Number(r.jumlah_blok) > 0).forEach(r => {
      rows.push({
        tanggal: r.tgl_konfirmasi || (d.tahun + '-01-01'),
        bukti: r.id_saldo,
        jenis: 'Saldo Awal',
        badgeCls: 'status-info',
        seri: `${r.seri_awal}–${r.seri_akhir}`,
        masuk: Number(r.jumlah_blok),
        keluar: 0,
        harga: Number(r.harga_per_blok)
      });
    });
    d.batchMasukList.filter(r => r.kode_benda === kodeBenda).forEach(r => {
      rows.push({
        tanggal: r.tgl_masuk,
        bukti: r.no_bukti_masuk,
        jenis: 'Masuk',
        badgeCls: 'status-ok',
        seri: `${r.seri_awal}–${r.seri_akhir}`,
        masuk: Number(r.jumlah_blok_masuk),
        keluar: 0,
        harga: Number(r.harga_per_blok)
      });
    });
    d.serahList.filter(r => r.kode_benda === kodeBenda).forEach(r => {
      rows.push({
        tanggal: r.tgl_serah,
        bukti: r.no_bukti_serah,
        jenis: 'Penyerahan',
        badgeCls: 'status-warn',
        seri: `${r.seri_awal}–${r.seri_akhir}`,
        masuk: 0,
        keluar: Number(r.jumlah_blok),
        harga: Number(r.harga_asal_per_blok)
      });
    });
    d.returList.filter(r => r.kode_benda === kodeBenda).forEach(r => {
      rows.push({
        tanggal: r.tgl_retur,
        bukti: r.no_bukti_retur,
        jenis: 'Retur ' + r.kondisi,
        badgeCls: r.kondisi === 'Layak' ? 'status-ok' : 'status-danger',
        seri: `${r.seri_awal}–${r.seri_akhir}`,
        masuk: r.kondisi === 'Layak' ? Number(r.jumlah_blok) : 0,
        keluar: 0,
        harga: Number(r.harga_asal_per_blok)
      });
    });
    rows.sort((a, b) => String(a.tanggal).localeCompare(String(b.tanggal)));
    let saldo = 0;
    return rows.map(r => {
      saldo = saldo + r.masuk - r.keluar;
      return Object.assign({}, r, { saldo_setelah: saldo });
    });
  }

  // --------------------------------------------------------------------------
  // 3. SALDO AWAL
  // --------------------------------------------------------------------------
  function renderSaldoAwal() {
    const d = STATE.boot;
    const total = d.saldoAwalList.length || 26;
    const conf = d.saldoAwalList.filter(r => r.status_konfirmasi === 'Terkonfirmasi').length;
    const pct = Math.round((conf / total) * 100);
    $('saldoAwalProgressText').textContent = `${conf} / ${total} Terkonfirmasi (${pct}%)`;
    $('saldoAwalProgressBar').style.width = pct + '%';

    const karcisMap = {};
    d.karcisList.forEach(k => { karcisMap[k.kode_benda] = k; });

    const filtered = d.saldoAwalList.filter(r => STATE.saFilter === 'ALL' || r.status_konfirmasi === STATE.saFilter);
    $('saldoAwalTbody').innerHTML = filtered.map(r => {
      const k = karcisMap[r.kode_benda] || {};
      const ok = r.status_konfirmasi === 'Terkonfirmasi';
      return `
        <tr>
          <td>
            <div class="item-name">${esc(k.nama_karcis || r.kode_benda)}</div>
            <div class="item-meta">${esc(r.kode_benda)} · ${esc(r.alasan_selisih_arsip || '-')}</div>
          </td>
          <td class="text-end num-bold">${fmtNum(r.jumlah_blok)}</td>
          <td class="text-end">${fmtNum(r.jumlah_lembar)}</td>
          <td><span class="mono-serial">${esc(r.seri_awal)}–${esc(r.seri_akhir)}</span></td>
          <td class="text-end">${fmtRp(r.harga_per_blok)}</td>
          <td class="text-end num-bold">${fmtRp(r.nilai_persediaan)}</td>
          <td><span class="status-pill ${ok ? 'status-ok' : 'status-warn'}">${esc(r.status_konfirmasi)}</span></td>
          <td class="text-end">
            <button class="btn-soft btn-sm" onclick="window.openConfirmSaldoModal('${esc(r.id_saldo)}')">
              <i class="bi bi-check2-square"></i> ${ok ? 'Ubah' : 'Konfirmasi'}
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  window.openConfirmSaldoModal = function (idSaldo) {
    const r = STATE.boot.saldoAwalList.find(x => x.id_saldo === idSaldo);
    const k = STATE.boot.karcisList.find(x => x.kode_benda === r.kode_benda) || {};
    $('saIdSaldo').value = r.id_saldo;
    $('saModalKarcisName').textContent = k.nama_karcis || r.kode_benda;
    $('saModalKarcisCode').textContent = `${r.kode_benda} · Tahun Buku ${r.periode_tahun}`;
    $('saJumlahBlok').value = r.jumlah_blok || 0;
    $('saHargaBlok').value = r.harga_per_blok || 0;
    $('saSeriAwal').value = r.seri_awal || '0000001';
    $('saSeriAkhir').value = r.seri_akhir || '0000000';
    $('saAlasan').value = r.alasan_selisih_arsip || '';
    bootstrap.Modal.getOrCreateInstance($('modalSaldoAwal')).show();
  };

  // --------------------------------------------------------------------------
  // 4. BARANG MASUK
  // --------------------------------------------------------------------------
  function renderBarangMasuk() {
    const d = STATE.boot;
    $('bmKodeBenda').innerHTML = d.karcisList.map(k =>
      `<option value="${esc(k.kode_benda)}">${esc(k.kode_benda)} — ${esc(k.nama_karcis)}</option>`
    ).join('');
    if (!$('bmTglMasuk').value) $('bmTglMasuk').value = todayIso();
    updateBarangMasukSerialHint();

    $('bmCountBadge').textContent = d.batchMasukList.length;
    const kMap = {};
    d.karcisList.forEach(k => { kMap[k.kode_benda] = k.nama_karcis; });

    $('barangMasukTbody').innerHTML = d.batchMasukList.map(bm => `
      <tr>
        <td>
          <div class="fw-bold">${esc(bm.no_bukti_masuk)}</div>
          <div class="item-meta">${esc(bm.tgl_masuk)}</div>
        </td>
        <td>
          <div class="fw-semibold">${esc(kMap[bm.kode_benda] || bm.kode_benda)}</div>
          <div class="item-meta">${esc(bm.kode_benda)} · ${fmtRp(bm.harga_per_blok)}/blok</div>
        </td>
        <td><span class="mono-serial">${esc(bm.seri_awal)}–${esc(bm.seri_akhir)}</span></td>
        <td class="text-end"><span class="num-masuk">+${fmtNum(bm.jumlah_blok_masuk)}</span> <span class="item-meta">(sisa ${fmtNum(bm.sisa_blok_batch)})</span></td>
        <td class="text-end num-bold">${fmtRp(bm.nilai_pengadaan)}</td>
      </tr>
    `).join('') || '<tr><td colspan="5" class="text-center text-muted py-4">Belum ada pencatatan barang masuk.</td></tr>';
  }

  function updateBarangMasukSerialHint() {
    if (!STATE.boot) return;
    const kode = $('bmKodeBenda').value;
    const k = STATE.boot.karcisList.find(x => x.kode_benda === kode);
    if (!k) return;
    const digit = Number(k.panjang_digit_seri) || 7;
    const isi = Number(k.isi_per_blok) || 100;
    const last = serialToInt(k.seri_tertinggi_terakhir);
    $('bmLastSerialHint').textContent = `Seri tertinggi sebelumnya: ${k.seri_tertinggi_terakhir || '0000000'}`;

    const blok = Number($('bmJumlahBlok').value) || 0;
    const harga = Number($('bmHargaBlok').value) || 0;
    const lembar = blok * isi;
    $('bmLembarHint').textContent = `= ${fmtNum(lembar)} lembar`;
    $('bmTotalNilaiPreview').textContent = fmtRp(blok * harga);

    const awal = padLeft(last + 1, digit);
    $('bmSeriAwal').value = awal;
    if (lembar > 0) {
      $('bmSeriAkhir').value = padLeft(serialToInt(awal) + lembar - 1, digit);
    } else {
      $('bmSeriAkhir').value = '';
    }
  }

  // --------------------------------------------------------------------------
  // 5. PERMINTAAN (SPBB)
  // --------------------------------------------------------------------------
  function renderPermintaan() {
    const d = STATE.boot;
    const q = ($('spbbSearchInput').value || '').trim().toLowerCase();
    const opdMap = {}, kMap = {};
    d.opdList.forEach(o => { opdMap[o.id_opd] = o.nama_opd; });
    d.karcisList.forEach(k => { kMap[k.kode_benda] = k; });

    const rows = d.spbbList.filter(s =>
      !q || s.no_spbb.toLowerCase().includes(q) || (opdMap[s.id_opd] || '').toLowerCase().includes(q)
    );

    $('spbbTbody').innerHTML = rows.map(s => {
      const k = kMap[s.kode_benda] || {};
      const stCls = s.status_spbb === 'Selesai' ? 'status-ok'
        : (s.status_spbb === 'Disetujui' ? 'status-info'
        : (s.status_spbb === 'Sebagian' ? 'status-warn' : 'status-muted'));
      return `
        <tr>
          <td>
            <div class="fw-bold">${esc(s.no_spbb)}</div>
            <div class="item-meta">${esc(s.tgl_permintaan)}</div>
          </td>
          <td>
            <div class="fw-semibold">${esc(opdMap[s.id_opd] || s.id_opd)}</div>
            <div class="item-meta">${esc(s.nama_koordinator)}</div>
          </td>
          <td>
            <div class="fw-semibold">${esc(k.nama_karcis || s.kode_benda)}</div>
            <div class="item-meta">${esc(s.kode_benda)}</div>
          </td>
          <td class="text-end">${fmtNum(s.blok_diminta)} <div class="item-meta">${fmtNum(s.lembar_diminta)} lbr</div></td>
          <td class="text-end num-bold">${fmtNum(s.blok_disetujui)}</td>
          <td class="text-end num-masuk">${fmtNum(s.blok_sudah_diserahkan)}</td>
          <td class="text-end num-keluar">${fmtNum(s.sisa_persetujuan)}</td>
          <td><span class="status-pill ${stCls}">${esc(s.status_spbb)}</span></td>
          <td class="text-end">
            <div class="d-inline-flex gap-1">
              ${Number(s.blok_sudah_diserahkan) < Number(s.blok_diminta) ? `<button class="btn-soft btn-sm" onclick="window.openApproveSpbbModal('${esc(s.id_spbb)}')" title="Catat Persetujuan"><i class="bi bi-check2"></i></button>` : ''}
              <button class="btn-soft btn-sm" onclick="window.previewSpbbDoc('${esc(s.id_spbb)}')" title="Cetak SPBB DPD II-57"><i class="bi bi-printer"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="9" class="text-center text-muted py-4">Belum ada data permintaan SPBB.</td></tr>';
  }

  window.openApproveSpbbModal = function (idSpbb) {
    const d = STATE.boot;
    const s = d.spbbList.find(x => x.id_spbb === idSpbb);
    if (!s) return;
    $('modalSpbbTitle').textContent = 'Catat Persetujuan ' + s.no_spbb;
    $('spbbEditId').value = s.id_spbb;
    $('spbbCreateFields').classList.add('d-none');
    $('spbbCatatanWrap').classList.add('d-none');
    $('spbbTglSetuju').value = s.tgl_persetujuan || todayIso();
    $('spbbBlokDisetujui').value = s.blok_disetujui || s.blok_diminta;
    $('spbbBlokDisetujui').max = s.blok_diminta;
    bootstrap.Modal.getOrCreateInstance($('modalSpbb')).show();
  };

  // --------------------------------------------------------------------------
  // 6. PENYERAHAN (BPPBBS/K)
  // --------------------------------------------------------------------------
  function renderPenyerahan() {
    const d = STATE.boot;
    const openSpbb = d.spbbList.filter(s => Number(s.sisa_persetujuan) > 0 && s.status_spbb !== 'Batal');
    const opdMap = {}, kMap = {};
    d.opdList.forEach(o => { opdMap[o.id_opd] = o.nama_opd; });
    d.karcisList.forEach(k => { kMap[k.kode_benda] = k.nama_karcis; });

    $('srSpbbSelect').innerHTML = openSpbb.length
      ? openSpbb.map(s => `<option value="${esc(s.id_spbb)}">${esc(s.no_spbb)} — ${esc(opdMap[s.id_opd] || s.id_opd)} (${esc(s.kode_benda)}, sisa ${s.sisa_persetujuan} blok)</option>`).join('')
      : '<option value="">Tidak ada SPBB dengan sisa persetujuan</option>';
    if (!$('srTglSerah').value) $('srTglSerah').value = todayIso();
    updatePenyerahanQuotaHint();

    $('srCountBadge').textContent = d.serahList.length;
    $('penyerahanTbody').innerHTML = d.serahList.map(sr => {
      const stCls = sr.status_setoran === 'Sudah disetor' ? 'status-ok' : (sr.status_setoran === 'Belum disetor' ? 'status-warn' : 'status-muted');
      return `
        <tr>
          <td>
            <div class="fw-bold">${esc(sr.no_bukti_serah)}</div>
            <div class="item-meta">${esc(sr.tgl_serah)}</div>
          </td>
          <td>
            <div class="fw-semibold">${esc(opdMap[sr.id_opd] || sr.id_opd)}</div>
            <div class="item-meta">${esc(kMap[sr.kode_benda] || sr.kode_benda)}</div>
          </td>
          <td><span class="mono-serial">${esc(sr.seri_awal)}–${esc(sr.seri_akhir)}</span></td>
          <td class="text-end num-bold">${fmtNum(sr.jumlah_blok)}</td>
          <td><span class="status-pill ${stCls}">${esc(sr.status_setoran)}</span></td>
          <td class="text-end">
            <button class="btn-soft btn-sm" onclick="window.previewBppbbsDoc('${esc(sr.id_serah)}', true)">
              <i class="bi bi-printer"></i> Cetak Ulang
            </button>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada konfirmasi penyerahan BPPBBS/K.</td></tr>';
  }

  function updatePenyerahanQuotaHint() {
    if (!STATE.boot) return;
    const idSpbb = $('srSpbbSelect').value;
    const spbb = STATE.boot.spbbList.find(s => s.id_spbb === idSpbb);
    const box = $('srQuotaInfo');
    if (!spbb) { box.classList.add('d-none'); return; }
    const inv = STATE.boot.inventory.find(i => i.kode_benda === spbb.kode_benda);
    const stok = inv ? inv.saldo_akhir_blok : 0;
    const maks = Math.min(Number(spbb.sisa_persetujuan), stok);
    box.classList.remove('d-none');
    box.innerHTML = `Sisa persetujuan SPBB: <strong>${spbb.sisa_persetujuan} blok</strong> · Stok gudang tersedia: <strong>${stok} blok</strong> · Maksimal serah: <strong class="text-success">${maks} blok</strong>`;
    $('srJumlahBlok').max = Math.max(1, maks);
  }

  // --------------------------------------------------------------------------
  // 7. PENGEMBALIAN / RETUR
  // --------------------------------------------------------------------------
  function renderRetur() {
    const d = STATE.boot;
    const opdMap = {}, kMap = {};
    d.opdList.forEach(o => { opdMap[o.id_opd] = o.nama_opd; });
    d.karcisList.forEach(k => { kMap[k.kode_benda] = k.nama_karcis; });

    $('rtSerahSelect').innerHTML = d.serahList.length
      ? d.serahList.map(sr => `<option value="${esc(sr.id_serah)}">${esc(sr.no_bukti_serah)} — ${esc(opdMap[sr.id_opd] || sr.id_opd)} (${esc(sr.kode_benda)} · ${sr.seri_awal}–${sr.seri_akhir})</option>`).join('')
      : '<option value="">Belum ada bukti penyerahan asal</option>';
    if (!$('rtTglRetur').value) $('rtTglRetur').value = todayIso();
    updateReturAsalHint();

    $('rtCountBadge').textContent = d.returList.length;
    $('returTbody').innerHTML = d.returList.map(rt => `
      <tr>
        <td>
          <div class="fw-bold">${esc(rt.no_bukti_retur)}</div>
          <div class="item-meta">${esc(rt.tgl_retur)}</div>
        </td>
        <td>
          <div class="fw-semibold">${esc(kMap[rt.kode_benda] || rt.kode_benda)}</div>
          <div class="item-meta">Asal: ${esc(rt.id_serah_asal)}</div>
        </td>
        <td><span class="mono-serial">${esc(rt.seri_awal)}–${esc(rt.seri_akhir)}</span></td>
        <td class="text-end num-bold">${fmtNum(rt.jumlah_blok)}</td>
        <td><span class="status-pill ${rt.kondisi === 'Layak' ? 'status-ok' : 'status-danger'}">${esc(rt.kondisi)}</span></td>
        <td class="text-end">${fmtRp(rt.nilai_retur)}</td>
      </tr>
    `).join('') || '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada pencatatan retur.</td></tr>';
  }

  function updateReturAsalHint() {
    if (!STATE.boot) return;
    const sr = STATE.boot.serahList.find(s => s.id_serah === $('rtSerahSelect').value);
    if (!sr) { $('rtAsalHint').textContent = ''; return; }
    $('rtAsalHint').textContent = `Rentang asal: ${sr.seri_awal}–${sr.seri_akhir} (${sr.jumlah_blok} blok)`;
    if (!$('rtSeriAwal').value) $('rtSeriAwal').value = sr.seri_awal;
  }

  // --------------------------------------------------------------------------
  // 8. MONITORING OPD
  // --------------------------------------------------------------------------
  function renderMonitoringOpd() {
    const d = STATE.boot;
    $('opdRekapTbody').innerHTML = d.opdRekap.map(o => `
      <tr>
        <td>
          <div class="fw-bold">${esc(o.nama_opd)}</div>
          <div class="item-meta">${esc(o.id_opd)}</div>
        </td>
        <td>
          <div class="fw-semibold">${esc(o.nama_koordinator)}</div>
          <div class="item-meta">NIP. ${esc(o.nip_koordinator || '-')}</div>
        </td>
        <td class="text-end">${fmtNum(o.bruto_blok)}</td>
        <td class="text-end num-masuk">${fmtNum(o.retur_layak_blok)}</td>
        <td class="text-end text-danger">${fmtNum(o.retur_rusak_blok)}</td>
        <td class="text-end num-bold">${fmtNum(o.bersih_blok)}</td>
        <td class="text-end num-bold">${fmtRp(o.nilai_persediaan)}</td>
        <td>
          <span class="status-pill status-ok">${o.sudah_disetor} Lunas</span>
          <span class="status-pill status-muted">${o.belum_ada_data_setoran + o.belum_disetor} Belum</span>
        </td>
      </tr>
    `).join('');
  }

  function renderOpdChart() {
    const d = STATE.boot;
    if (!d) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const textColor = isDark ? '#B2CFC4' : '#475C55';

    if (STATE.charts.opd) STATE.charts.opd.destroy();
    STATE.charts.opd = new Chart($('opdDistributionChart'), {
      type: 'bar',
      data: {
        labels: d.opdRekap.map(o => o.nama_opd),
        datasets: [
          { label: 'Penyerahan Bruto', data: d.opdRekap.map(o => o.bruto_blok), backgroundColor: '#3B82F6', borderRadius: 6 },
          { label: 'Retur', data: d.opdRekap.map(o => o.retur_layak_blok + o.retur_rusak_blok), backgroundColor: '#EAB308', borderRadius: 6 },
          { label: 'Penyerahan Bersih', data: d.opdRekap.map(o => o.bersih_blok), backgroundColor: '#0D8A5A', borderRadius: 6 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, ticks: { color: textColor } },
          y: { beginAtZero: true, ticks: { color: textColor, precision: 0 } }
        }
      }
    });
  }

  // --------------------------------------------------------------------------
  // 9. SETORAN SUSULAN
  // --------------------------------------------------------------------------
  function renderSetoran() {
    const d = STATE.boot;
    const opdMap = {}, kMap = {};
    d.opdList.forEach(o => { opdMap[o.id_opd] = o.nama_opd; });
    d.karcisList.forEach(k => { kMap[k.kode_benda] = k.nama_karcis; });

    const cNoData = d.serahList.filter(s => s.status_setoran === 'Belum ada data').length;
    const cBelum = d.serahList.filter(s => s.status_setoran === 'Belum disetor').length;
    const cSudah = d.serahList.filter(s => s.status_setoran === 'Sudah disetor').length;

    $('setoranCountNoData').textContent = cNoData;
    $('setoranCountBelum').textContent = cBelum;
    $('setoranCountSudah').textContent = cSudah;

    $('setoranTbody').innerHTML = d.serahList.map(s => {
      const cls = s.status_setoran === 'Sudah disetor' ? 'status-ok' : (s.status_setoran === 'Belum disetor' ? 'status-warn' : 'status-muted');
      return `
        <tr>
          <td><div class="fw-bold">${esc(s.no_bukti_serah)}</div><div class="item-meta">${esc(s.tgl_serah)}</div></td>
          <td><div class="fw-semibold">${esc(opdMap[s.id_opd] || s.id_opd)}</div><div class="item-meta">${esc(kMap[s.kode_benda] || s.kode_benda)}</div></td>
          <td class="text-end">${fmtRp(s.nilai_nominal_tarif)}</td>
          <td><span class="status-pill ${cls}">${esc(s.status_setoran)}</span></td>
          <td><div>${esc(s.tgl_setoran || '-')}</div><div class="item-meta">${esc(s.no_bukti_setoran || '-')}</div></td>
          <td class="text-end num-bold">${fmtRp(s.nominal_setoran)}</td>
          <td class="text-end">
            <button class="btn-soft btn-sm" onclick="window.openSetoranModal('${esc(s.id_serah)}')">Perbarui</button>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="7" class="text-center text-muted py-4">Belum ada data penyerahan.</td></tr>';
  }

  window.openSetoranModal = function (idSerah) {
    const sr = STATE.boot.serahList.find(s => s.id_serah === idSerah);
    if (!sr) return;
    $('setoranIdSerah').value = sr.id_serah;
    $('setoranStatusSelect').value = sr.status_setoran || 'Belum ada data';
    $('setoranTglInput').value = sr.tgl_setoran || todayIso();
    $('setoranNominalInput').value = sr.nominal_setoran || 0;
    $('setoranBuktiInput').value = sr.no_bukti_setoran || '';
    bootstrap.Modal.getOrCreateInstance($('modalSetoran')).show();
  };

  // --------------------------------------------------------------------------
  // 10. OPNAME & TUTUP PERIODE
  // --------------------------------------------------------------------------
  function renderOpname() {
    const d = STATE.boot;
    if (!$('opnameTanggalInput').value) $('opnameTanggalInput').value = todayIso();

    $('opnameInputTbody').innerHTML = d.inventory.map(it => `
      <tr data-opn-kode="${esc(it.kode_benda)}" data-opn-buku="${it.saldo_akhir_blok}">
        <td>
          <div class="fw-bold">${esc(it.nama_karcis)}</div>
          <div class="item-meta">${esc(it.kode_benda)}</div>
        </td>
        <td class="text-end num-bold">${fmtNum(it.saldo_akhir_blok)}</td>
        <td class="text-end"><input type="number" class="form-control form-control-sm text-end opn-fisik-input" value="${it.saldo_akhir_blok}" min="0"></td>
        <td class="text-end"><span class="status-pill status-ok opn-selisih-badge">0</span></td>
        <td><input type="text" class="form-control form-control-sm opn-alasan-input" placeholder="Catatan jika ada selisih..."></td>
      </tr>
    `).join('');

    document.querySelectorAll('.opn-fisik-input').forEach(inp => {
      inp.addEventListener('input', e => {
        const tr = e.target.closest('tr');
        const buku = Number(tr.dataset.opnBuku) || 0;
        const fisik = Number(e.target.value) || 0;
        const diff = fisik - buku;
        const badge = tr.querySelector('.opn-selisih-badge');
        badge.textContent = (diff > 0 ? '+' : '') + diff;
        badge.className = 'status-pill opn-selisih-badge ' + (diff === 0 ? 'status-ok' : 'status-danger');
      });
    });

    $('opnameHistoryTbody').innerHTML = d.opnameList.map(o => `
      <tr>
        <td><div class="fw-bold">${esc(o.periode)}</div><div class="item-meta">${esc(o.tgl_opname)}</div></td>
        <td>${esc(o.kode_benda)}</td>
        <td class="text-end">${fmtNum(o.saldo_buku_blok)}</td>
        <td class="text-end">${fmtNum(o.stok_fisik_blok)}</td>
        <td class="text-end fw-bold">${esc(o.selisih_blok)}</td>
        <td><span class="status-pill ${o.status_tutup === 'Ditutup' ? 'status-ok' : 'status-warn'}">${esc(o.status_tutup)}</span></td>
      </tr>
    `).join('') || '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada riwayat opname tersimpan.</td></tr>';
  }

  // --------------------------------------------------------------------------
  // 11. LAPORAN & CETAK FORMULIR RESMI (SPBB, BPPBBS/K, REKAP 18 KOLOM)
  // --------------------------------------------------------------------------
  function renderLaporanSelects() {
    $('lapJenisSelect').innerHTML = STATE.boot.karcisList.map(k =>
      `<option value="${esc(k.kode_benda)}">${esc(k.kode_benda)} — ${esc(k.nama_karcis)}</option>`
    ).join('');
  }

  function openPrintPreview(title, htmlContent, logPayload) {
    $('previewModalTitle').textContent = title;
    $('previewPrintArea').innerHTML = htmlContent;
    bootstrap.Modal.getOrCreateInstance($('printPreviewModal')).show();
    if (logPayload) {
      SiresoAPI.call('audit.logPrint', logPayload).catch(() => {});
    }
  }

  function buildKopSurat(formBadge) {
    const cfg = (STATE.boot && STATE.boot.config) || {};
    return `
      <div class="print-kop">
        <div>
          <div style="font-size:13px; font-weight:700;">PEMERINTAH KABUPATEN SIDENRENG RAPPANG</div>
          <div style="font-size:16px; font-weight:800;">${esc((cfg.INSTANSI_LENGKAP || 'BADAN PENDAPATAN DAERAH').toUpperCase())}</div>
          <div style="font-size:11px; color:#4B5563;">${esc(cfg.ALAMAT_INSTANSI || 'Kabupaten Sidenreng Rappang')}</div>
        </div>
        ${formBadge ? `<div class="print-form-badge">${esc(formBadge)}</div>` : ''}
      </div>
    `;
  }

  window.previewSpbbDoc = function (idSpbb) {
    const d = STATE.boot;
    const s = d.spbbList.find(x => x.id_spbb === idSpbb);
    if (!s) return;
    const opd = d.opdList.find(o => o.id_opd === s.id_opd) || {};
    const k = d.karcisList.find(x => x.kode_benda === s.kode_benda) || {};
    const isi = Number(k.isi_per_blok) || 100;
    const cfg = d.config || {};

    const html = `
      ${buildKopSurat('SPBB • DPD II-57')}
      <div class="text-center mb-3">
        <div style="font-size:15px; font-weight:700; text-decoration:underline;">SURAT PERMINTAAN BENDA BERHARGA (SPBB)</div>
        <div style="font-size:12px;">Nomor: ${esc(s.no_spbb)}</div>
      </div>
      <table style="width:100%; font-size:12px; margin-bottom:10px;">
        <tr><td style="width:22%;">OPD / Unit</td><td>: ${esc(opd.nama_opd || s.id_opd)}</td><td style="width:22%;">Tanggal Minta</td><td>: ${esc(s.tgl_permintaan)}</td></tr>
        <tr><td>Koordinator</td><td>: ${esc(s.nama_koordinator)}</td><td>Tgl Disetujui</td><td>: ${esc(s.tgl_persetujuan || '-')}</td></tr>
      </table>
      <table class="print-table">
        <thead>
          <tr><th>No</th><th>Jenis Benda Berharga</th><th>Diminta (Blok / Lembar)</th><th>Disetujui (Blok / Lembar)</th><th>Keterangan</th></tr>
        </thead>
        <tbody>
          <tr>
            <td class="text-center">1</td>
            <td><strong>${esc(k.nama_karcis || s.kode_benda)}</strong><br><small>Kode: ${esc(s.kode_benda)} · Tarif ${fmtRp(k.tarif_per_lembar)}/lbr</small></td>
            <td class="text-center">${fmtNum(s.blok_diminta)} Blok (${fmtNum(s.lembar_diminta)} Lbr)</td>
            <td class="text-center"><strong>${fmtNum(s.blok_disetujui)} Blok</strong> (${fmtNum(Number(s.blok_disetujui) * isi)} Lbr)</td>
            <td>${esc(s.catatan || '-')}</td>
          </tr>
        </tbody>
      </table>
      <div class="print-ttd-grid">
        <div><div>Pemohon / Koordinator Pemungut</div><div class="print-ttd-space"></div><div><strong>${esc(s.nama_koordinator)}</strong></div><div>NIP. ${esc(opd.nip_koordinator || '-')}</div></div>
        <div><div>Menyetujui / Bendahara Barang</div><div class="print-ttd-space"></div><div><strong>${esc(cfg.BENDAHARA_NAMA || 'Bendahara Barang')}</strong></div><div>NIP. ${esc(cfg.BENDAHARA_NIP || '-')}</div></div>
      </div>
    `;
    openPrintPreview('Pratinjau SPBB — ' + s.no_spbb, html, { aksi: 'CETAK_SPBB', refId: s.no_spbb, detail: 'Cetak pratinjau SPBB' });
  };

  window.previewBppbbsDoc = function (idSerah, isReprint) {
    const d = STATE.boot;
    const sr = d.serahList.find(x => x.id_serah === idSerah);
    if (!sr) return;
    const opd = d.opdList.find(o => o.id_opd === sr.id_opd) || {};
    const k = d.karcisList.find(x => x.kode_benda === sr.kode_benda) || {};
    const cfg = d.config || {};

    const html = `
      ${buildKopSurat('BPPBBS/K • DPD II-58B')}
      <div class="text-center mb-3">
        <div style="font-size:15px; font-weight:700; text-decoration:underline;">BUKTI PENGELUARAN / PENGAMBILAN BENDA BERHARGA</div>
        <div style="font-size:12px;">Nomor: ${esc(sr.no_bukti_serah)} · Acuan SPBB: ${esc(sr.id_spbb)}</div>
      </div>
      <table style="width:100%; font-size:12px; margin-bottom:10px;">
        <tr><td style="width:22%;">OPD Penerima</td><td>: ${esc(opd.nama_opd || sr.id_opd)}</td><td style="width:22%;">Tanggal</td><td>: ${esc(sr.tgl_serah)}</td></tr>
        <tr><td>Koordinator</td><td>: ${esc(sr.nama_koordinator)}</td><td>Status Setoran</td><td>: ${esc(sr.status_setoran)}</td></tr>
      </table>
      <table class="print-table">
        <thead>
          <tr><th>No</th><th>Jenis Benda Berharga</th><th>Nomor Seri</th><th>Jumlah (Blok / Lbr)</th><th>Harga / Blok</th><th>Nilai Persediaan</th></tr>
        </thead>
        <tbody>
          <tr>
            <td class="text-center">1</td>
            <td><strong>${esc(k.nama_karcis || sr.kode_benda)}</strong><br><small>Kode: ${esc(sr.kode_benda)} · Tarif ${fmtRp(k.tarif_per_lembar)}/lbr</small></td>
            <td class="text-center" style="font-family:monospace;">${esc(sr.seri_awal)}–${esc(sr.seri_akhir)}</td>
            <td class="text-center">${fmtNum(sr.jumlah_blok)} Blok (${fmtNum(sr.jumlah_lembar)} Lbr)</td>
            <td class="text-end">${fmtRp(sr.harga_asal_per_blok)}</td>
            <td class="text-end"><strong>${fmtRp(sr.nilai_persediaan)}</strong></td>
          </tr>
        </tbody>
      </table>
      <div style="font-size:11px; color:#4B5563;">Nilai nominal tarif tertera (${fmtRp(sr.nilai_nominal_tarif)}) bukan bukti uang yang sudah disetor ke kas daerah.</div>
      <div class="print-ttd-grid">
        <div><div>Yang Menerima,<br>Koordinator Pemungut</div><div class="print-ttd-space"></div><div><strong>${esc(sr.nama_koordinator)}</strong></div><div>NIP. ${esc(opd.nip_koordinator || '-')}</div></div>
        <div><div>Yang Menyerahkan,<br>Bendahara Barang</div><div class="print-ttd-space"></div><div><strong>${esc(cfg.BENDAHARA_NAMA || 'Bendahara Barang')}</strong></div><div>NIP. ${esc(cfg.BENDAHARA_NIP || '-')}</div></div>
      </div>
      <div style="margin-top:18px; font-size:10.5px; color:#6B7280; font-style:italic;">Cetak ulang tidak mengurangi saldo gudang · SI-RESO Bapenda Sidrap</div>
    `;
    openPrintPreview('Pratinjau BPPBBS/K — ' + sr.no_bukti_serah, html, {
      aksi: isReprint ? 'CETAK_ULANG' : 'CETAK_BPPBBS',
      refId: sr.no_bukti_serah,
      detail: 'Cetak bukti BPPBBS/K (saldo gudang tetap).'
    });
  };

  function previewKartuStok(kodeBenda) {
    const item = STATE.boot.inventory.find(i => i.kode_benda === kodeBenda);
    if (!item) return;
    const rows = buildKartuStokLedger(kodeBenda);
    const html = `
      ${buildKopSurat('KARTU STOK')}
      <div class="mb-2"><strong>${esc(item.kode_benda)} — ${esc(item.nama_karcis)}</strong> (${esc(item.kelompok)}, Tarif ${fmtRp(item.tarif_per_lembar)}/lbr)</div>
      <table class="print-table">
        <thead><tr><th>Tanggal</th><th>No. Bukti</th><th>Mutasi</th><th>Rentang Seri</th><th>Masuk</th><th>Keluar</th><th>Saldo (Blok)</th></tr></thead>
        <tbody>
          ${rows.map(r => `<tr><td>${esc(r.tanggal)}</td><td>${esc(r.bukti)}</td><td>${esc(r.jenis)}</td><td style="font-family:monospace;">${esc(r.seri)}</td><td class="text-end">${r.masuk || '-'}</td><td class="text-end">${r.keluar || '-'}</td><td class="text-end"><strong>${r.saldo_setelah}</strong></td></tr>`).join('') || '<tr><td colspan="7" class="text-center">Belum ada mutasi.</td></tr>'}
        </tbody>
      </table>
    `;
    openPrintPreview('Kartu Stok — ' + item.kode_benda, html, { aksi: 'CETAK_KARTU_STOK', refId: kodeBenda, detail: 'Cetak Kartu Stok' });
  }

  function previewRekap18() {
    const d = STATE.boot;
    const html = `
      ${buildKopSurat('REKAP 18 KOLOM')}
      <div class="text-center mb-3">
        <div style="font-size:14px; font-weight:700;">REKAPITULASI PERSEDIAAN BENDA BERHARGA (18 KOLOM)</div>
        <div style="font-size:12px;">Buku ${esc(d.tahun)}</div>
      </div>
      <div style="overflow-x:auto;">
      <table class="print-table" style="font-size:10px;">
        <thead>
          <tr>
            <th>1.No</th><th>2.Kode</th><th>3.Jenis Karcis</th><th>4.Kelompok</th><th>5.Tarif</th><th>6.Isi/Blok</th>
            <th>7.Awal(Blok)</th><th>8.Awal(Rp)</th><th>9.Masuk(Blok)</th><th>10.Masuk(Rp)</th>
            <th>11.Bruto(Blok)</th><th>12.Retur Layak</th><th>13.Retur Rusak</th><th>14.Bersih(Blok)</th>
            <th>15.Keluar(Rp)</th><th>16.Akhir(Blok)</th><th>17.Akhir(Rp)</th><th>18.Seri Akhir</th>
          </tr>
        </thead>
        <tbody>
          ${d.inventory.map((i, idx) => `
            <tr>
              <td>${idx + 1}</td><td>${esc(i.kode_benda)}</td><td>${esc(i.nama_karcis)}</td><td>${esc(i.kelompok)}</td>
              <td class="text-end">${fmtRp(i.tarif_per_lembar)}</td><td class="text-center">${i.isi_per_blok}</td>
              <td class="text-end">${i.saldo_awal_blok}</td><td class="text-end">${fmtRp(i.saldo_awal_nilai)}</td>
              <td class="text-end">${i.masuk_blok}</td><td class="text-end">${fmtRp(i.masuk_nilai)}</td>
              <td class="text-end">${i.keluar_bruto_blok}</td><td class="text-end">${i.retur_layak_blok}</td>
              <td class="text-end">${i.retur_rusak_blok}</td><td class="text-end">${i.keluar_bersih_blok}</td>
              <td class="text-end">${fmtRp(i.keluar_bersih_nilai)}</td><td class="text-end"><strong>${i.saldo_akhir_blok}</strong></td>
              <td class="text-end"><strong>${fmtRp(i.saldo_akhir_nilai)}</strong></td><td style="font-family:monospace;">${esc(i.seri_tertinggi_terakhir)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      </div>
    `;
    openPrintPreview('Rekap Persediaan 18 Kolom — Buku ' + d.tahun, html, { aksi: 'CETAK_REKAP_18', refId: d.tahun, detail: 'Pratinjau Rekap 18 Kolom' });
  }

  function downloadCsv(filename, headers, rows) {
    const csv = [headers.join(',')].concat(rows.map(r => r.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(','))).join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // --------------------------------------------------------------------------
  // 12. MASTER DATA CRUD
  // --------------------------------------------------------------------------
  function renderMaster() {
    const d = STATE.boot;
    document.querySelectorAll('[data-master-tab]').forEach(b => b.classList.toggle('active-filter', b.dataset.masterTab === STATE.masterTab));
    const box = $('masterTableContainer');

    if (STATE.masterTab === 'karcis') {
      box.innerHTML = `<table class="data-table"><thead><tr><th>Kode</th><th>Nama Karcis</th><th>Kelompok</th><th class="text-end">Tarif/Lbr</th><th>Seri Akhir</th><th class="text-end">Aksi</th></tr></thead><tbody>` +
        d.karcisList.map(k => `<tr><td class="fw-bold">${esc(k.kode_benda)}</td><td>${esc(k.nama_karcis)}</td><td>${esc(k.kelompok)}</td><td class="text-end">${fmtRp(k.tarif_per_lembar)}</td><td><span class="mono-serial">${esc(k.seri_tertinggi_terakhir)}</span></td><td class="text-end"><div class="d-inline-flex gap-1"><button class="btn-soft btn-sm" onclick="window.openMasterEdit('karcis','${esc(k.kode_benda)}')"><i class="bi bi-pencil"></i> Edit</button><button class="btn-soft btn-soft-danger btn-sm" onclick="window.deleteMasterItem('karcis','${esc(k.kode_benda)}','${esc(k.nama_karcis)}')" title="Hapus Jenis Karcis"><i class="bi bi-trash"></i> Hapus</button></div></td></tr>`).join('') + `</tbody></table>`;
    } else if (STATE.masterTab === 'opd') {
      box.innerHTML = `<table class="data-table"><thead><tr><th>ID</th><th>Nama OPD</th><th>Koordinator Aktif</th><th>NIP</th><th class="text-end">Aksi</th></tr></thead><tbody>` +
        d.opdList.map(o => `<tr><td class="fw-bold">${esc(o.id_opd)}</td><td>${esc(o.nama_opd)}</td><td>${esc(o.nama_koordinator_aktif)}</td><td><span class="mono-serial">${esc(o.nip_koordinator)}</span></td><td class="text-end"><div class="d-inline-flex gap-1"><button class="btn-soft btn-sm" onclick="window.openMasterEdit('opd','${esc(o.id_opd)}')"><i class="bi bi-pencil"></i> Edit</button><button class="btn-soft btn-soft-danger btn-sm" onclick="window.deleteMasterItem('opd','${esc(o.id_opd)}','${esc(o.nama_opd)}')" title="Hapus OPD & Koordinator"><i class="bi bi-trash"></i> Hapus</button></div></td></tr>`).join('') + `</tbody></table>`;
    } else {
      box.innerHTML = `<table class="data-table"><thead><tr><th>ID</th><th>Peran</th><th>Nama Pejabat</th><th>NIP</th><th class="text-end">Aksi</th></tr></thead><tbody>` +
        d.pejabatList.map(p => `<tr><td class="fw-bold">${esc(p.id_pejabat)}</td><td>${esc(p.peran_penandatangan)}</td><td>${esc(p.nama_pejabat)}</td><td><span class="mono-serial">${esc(p.nip)}</span></td><td class="text-end"><div class="d-inline-flex gap-1"><button class="btn-soft btn-sm" onclick="window.openMasterEdit('pejabat','${esc(p.id_pejabat)}')"><i class="bi bi-pencil"></i> Edit</button><button class="btn-soft btn-soft-danger btn-sm" onclick="window.deleteMasterItem('pejabat','${esc(p.id_pejabat)}','${esc(p.nama_pejabat)}')" title="Hapus Pejabat"><i class="bi bi-trash"></i> Hapus</button></div></td></tr>`).join('') + `</tbody></table>`;
    }
  }

  window.deleteMasterItem = async function (tab, id, label) {
    const typeName = tab === 'karcis' ? 'jenis karcis' : (tab === 'opd' ? 'OPD & koordinator' : 'pejabat penanda tangan');
    if (!confirm(`Yakin ingin menghapus ${typeName} "${label}" (${id})?`)) return;
    if (tab === 'karcis') {
      await runMutation('master.deleteKarcis', { kode_benda: id });
    } else if (tab === 'opd') {
      await runMutation('master.deleteOPD', { id_opd: id });
    } else {
      await runMutation('master.deletePejabat', { id_pejabat: id });
    }
  };

  window.openMasterEdit = function (tab, id) {
    STATE.masterTab = tab;
    const d = STATE.boot;
    const body = $('modalMasterBody');
    if (tab === 'karcis') {
      const k = d.karcisList.find(x => x.kode_benda === id) || {};
      $('modalMasterTitle').textContent = id ? 'Edit Jenis Karcis' : 'Tambah Jenis Karcis';
      body.innerHTML = `
        <div class="mb-2"><label class="form-label">Kode Benda</label><input id="mKode" class="form-control" value="${esc(k.kode_benda || '')}" ${id ? 'readonly' : ''} required></div>
        <div class="mb-2"><label class="form-label">Nama Karcis</label><input id="mNama" class="form-control" value="${esc(k.nama_karcis || '')}" required></div>
        <div class="row g-2">
          <div class="col-6"><label class="form-label">Kelompok</label><select id="mKelompok" class="form-select">${['Pasar', 'Parkir khusus', 'Parkir tepi jalan', 'Wisata', 'Kebersihan'].map(g => `<option ${k.kelompok === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
          <div class="col-6"><label class="form-label">Tarif / Lembar (Rp)</label><input type="number" id="mTarif" class="form-control" value="${k.tarif_per_lembar || 2000}" required></div>
        </div>
      `;
    } else if (tab === 'opd') {
      const o = d.opdList.find(x => x.id_opd === id) || {};
      $('modalMasterTitle').textContent = id ? 'Edit OPD & Koordinator' : 'Tambah OPD';
      body.innerHTML = `
        <input type="hidden" id="mOpdId" value="${esc(o.id_opd || '')}">
        <div class="mb-2"><label class="form-label">Nama OPD</label><input id="mOpdNama" class="form-control" value="${esc(o.nama_opd || '')}" required></div>
        <div class="mb-2"><label class="form-label">Nama Koordinator Aktif</label><input id="mOpdKoord" class="form-control" value="${esc(o.nama_koordinator_aktif || '')}" required></div>
        <div class="mb-2"><label class="form-label">NIP Koordinator</label><input id="mOpdNip" class="form-control" value="${esc(o.nip_koordinator || '')}"></div>
      `;
    } else {
      const p = d.pejabatList.find(x => x.id_pejabat === id) || {};
      $('modalMasterTitle').textContent = id ? 'Edit Pejabat' : 'Tambah Pejabat';
      body.innerHTML = `
        <input type="hidden" id="mPjbId" value="${esc(p.id_pejabat || '')}">
        <div class="mb-2"><label class="form-label">Peran Penandatangan</label><input id="mPjbPeran" class="form-control" value="${esc(p.peran_penandatangan || '')}" required></div>
        <div class="mb-2"><label class="form-label">Nama Pejabat</label><input id="mPjbNama" class="form-control" value="${esc(p.nama_pejabat || '')}" required></div>
        <div class="mb-2"><label class="form-label">NIP</label><input id="mPjbNip" class="form-control" value="${esc(p.nip || '')}"></div>
      `;
    }
    bootstrap.Modal.getOrCreateInstance($('modalMaster')).show();
  };

  // --------------------------------------------------------------------------
  // 13. PENGATURAN, RAHASIA MASKING, MIGRASI & AUDIT LOG
  // --------------------------------------------------------------------------
  function renderPengaturan() {
    const d = STATE.boot;
    const cfg = d.config || {};
    $('setInstansi').value = cfg.INSTANSI_LENGKAP || '';
    $('setAlamat').value = cfg.ALAMAT_INSTANSI || '';
    $('setBendaharaNama').value = cfg.BENDAHARA_NAMA || '';
    $('setBendaharaNip').value = cfg.BENDAHARA_NIP || '';

    const rah = d.rahasiaStatus || {};
    $('rahAdminEmail').value = rah.ADMIN_EMAIL || '';
    $('rahClientIdMask').textContent = rah.hasGoogleClientId ? `(Tersimpan: ${rah.GOOGLE_CLIENT_ID})` : '(Belum diset)';
    $('setSsIdReadonly').value = (d.storage && d.storage.spreadsheetId) || '';
    $('setDriveIdReadonly').value = (d.storage && d.storage.rootFolderId) || '';

    $('auditLogTbody').innerHTML = d.auditList.map(a => {
      const cls = String(a.aksi).includes('DITOLAK') ? 'status-danger' : (String(a.aksi).includes('CETAK') ? 'status-warn' : 'status-ok');
      return `
        <tr>
          <td class="item-meta">${esc(a.timestamp)}</td>
          <td>${esc(a.email_user)}</td>
          <td><span class="status-pill ${cls}">${esc(a.aksi)}</span></td>
          <td><span class="mono-serial">${esc(a.referensi_id)}</span></td>
          <td>${esc(a.detail)}</td>
        </tr>
      `;
    }).join('');
  }

  // ==========================================================================
  // EVENT BINDINGS & MUTATION HANDLERS
  // ==========================================================================
  function bindEvents() {
    $('themeToggleBtn').addEventListener('click', toggleTheme);
    $('sidebarToggleBtn').addEventListener('click', () => {
      if (window.innerWidth < 992) {
        $('appSidebar').classList.toggle('open');
        $('sidebarBackdrop').classList.toggle('show');
      } else {
        $('appShell').classList.toggle('sidebar-collapsed');
        setTimeout(() => {
          Object.values(STATE.charts).forEach(ch => { if (ch && typeof ch.resize === 'function') ch.resize(); });
        }, 260);
      }
    });
    $('sidebarBackdrop').addEventListener('click', () => {
      $('appSidebar').classList.remove('open');
      $('sidebarBackdrop').classList.remove('show');
    });

    document.querySelectorAll('.sidebar-link').forEach(btn => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.section));
    });

    // Quick Gas URL override
    $('saveQuickGasUrlBtn').addEventListener('click', () => {
      const url = $('quickGasUrlInput').value.trim();
      if (!url.startsWith('https://script.google.com/')) {
        showToast('Masukkan URL Web App GAS yang valid.', true);
        return;
      }
      SiresoAPI.setGasUrlOverride(url);
      $('endpointWarningBox').classList.add('d-none');
      showToast('URL endpoint GAS tersimpan di browser.');
      initAuthGate();
    });

    $('togglePassBtn').addEventListener('click', () => {
      const inp = $('loginPassword');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    $('loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      setBusy(true, 'Memverifikasi kredensial...');
      try {
        const res = await SiresoAPI.call('auth.loginPass', {
          username: $('loginUsername').value.trim(),
          password: $('loginPassword').value
        });
        if (!res.success) {
          $('authAlertText').textContent = res.message;
          $('authAlertBox').classList.remove('d-none');
          return;
        }
        SiresoAPI.setSession(res.data.token, res.data.user);
        $('authAlertBox').classList.add('d-none');
        showAppShell();
        await loadBootstrap(true);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        setBusy(false);
      }
    });

    $('logoutBtn').addEventListener('click', async () => {
      try { await SiresoAPI.call('auth.logout', {}); } catch (e) {}
      SiresoAPI.clearSession();
      location.reload();
    });

    window.addEventListener('sireso:unauthorized', e => {
      showToast(e.detail || 'Sesi berakhir. Silakan login kembali.', true);
      $('appShell').classList.add('d-none');
      $('authGate').classList.remove('d-none');
    });

    $('forceRefreshBtn').addEventListener('click', () => loadBootstrap(true));
    $('filterTahunSelect').addEventListener('change', e => { STATE.tahun = e.target.value; loadBootstrap(true); });
    $('filterRentangSelect').addEventListener('change', e => { STATE.rentang = e.target.value; loadBootstrap(true); });

    // Instant client-side filters
    $('dashSearchInput').addEventListener('input', renderDashInventoryTable);
    $('dashKelompokFilter').addEventListener('change', renderDashInventoryTable);
    $('chartMoveMode').addEventListener('change', renderDashboardCharts);
    $('persediaanSearchInput').addEventListener('input', renderPersediaan);
    $('persediaanKelompokFilter').addEventListener('change', renderPersediaan);
    $('spbbSearchInput').addEventListener('input', renderPermintaan);

    document.querySelectorAll('[data-sa-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-sa-filter]').forEach(b => b.classList.remove('active-filter'));
        btn.classList.add('active-filter');
        STATE.saFilter = btn.dataset.saFilter;
        renderSaldoAwal();
      });
    });

    // Quick Transaction Modal
    $('openQuickTxBtn').addEventListener('click', () => bootstrap.Modal.getOrCreateInstance($('modalQuickTx')).show());
    document.querySelectorAll('[data-quick-nav]').forEach(btn => {
      btn.addEventListener('click', () => {
        bootstrap.Modal.getInstance($('modalQuickTx')).hide();
        navigateTo(btn.dataset.quickNav);
      });
    });

    // Barang Masuk Live Hints
    ['bmKodeBenda', 'bmJumlahBlok', 'bmHargaBlok'].forEach(id => {
      $(id).addEventListener('input', updateBarangMasukSerialHint);
      $(id).addEventListener('change', updateBarangMasukSerialHint);
    });

    $('srSpbbSelect').addEventListener('change', updatePenyerahanQuotaHint);
    $('rtSerahSelect').addEventListener('change', updateReturAsalHint);

    // Submit: Konfirmasi Saldo Awal
    $('formConfirmSaldoAwal').addEventListener('submit', async e => {
      e.preventDefault();
      await runMutation('saldoAwal.confirm', {
        id_saldo: $('saIdSaldo').value,
        jumlah_blok: $('saJumlahBlok').value,
        harga_per_blok: $('saHargaBlok').value,
        seri_awal: $('saSeriAwal').value,
        seri_akhir: $('saSeriAkhir').value,
        alasan_selisih_arsip: $('saAlasan').value
      }, 'modalSaldoAwal');
    });

    // Submit: Barang Masuk
    $('formBarangMasuk').addEventListener('submit', async e => {
      e.preventDefault();
      const ok = await runMutation('barangMasuk.add', {
        kode_benda: $('bmKodeBenda').value,
        tgl_masuk: $('bmTglMasuk').value,
        no_bukti_masuk: $('bmNoBukti').value,
        jumlah_blok_masuk: $('bmJumlahBlok').value,
        harga_per_blok: $('bmHargaBlok').value,
        seri_awal: $('bmSeriAwal').value,
        seri_akhir: $('bmSeriAkhir').value,
        keterangan: $('bmKeterangan').value
      });
      if (ok) $('formBarangMasuk').reset();
    });

    // Modal SPBB Baru
    $('openNewSpbbModalBtn').addEventListener('click', () => {
      const d = STATE.boot;
      $('modalSpbbTitle').textContent = 'Catat Permintaan SPBB';
      $('spbbEditId').value = '';
      $('spbbCreateFields').classList.remove('d-none');
      $('spbbCatatanWrap').classList.remove('d-none');
      $('spbbOpdSelect').innerHTML = d.opdList.map(o => `<option value="${esc(o.id_opd)}">${esc(o.nama_opd)} — ${esc(o.nama_koordinator_aktif)}</option>`).join('');
      $('spbbKarcisSelect').innerHTML = d.karcisList.map(k => `<option value="${esc(k.kode_benda)}">${esc(k.kode_benda)} — ${esc(k.nama_karcis)}</option>`).join('');
      $('spbbTglMinta').value = todayIso();
      $('spbbBlokDiminta').value = '';
      $('spbbBlokDisetujui').value = '';
      $('spbbLembarHint').textContent = '= 0 lembar';
      bootstrap.Modal.getOrCreateInstance($('modalSpbb')).show();
    });

    $('spbbBlokDiminta').addEventListener('input', e => {
      $('spbbLembarHint').textContent = `= ${fmtNum((Number(e.target.value) || 0) * 100)} lembar`;
    });

    $('formSpbb').addEventListener('submit', async e => {
      e.preventDefault();
      const editId = $('spbbEditId').value;
      if (editId) {
        await runMutation('spbb.approve', {
          id_spbb: editId,
          tgl_persetujuan: $('spbbTglSetuju').value,
          blok_disetujui: $('spbbBlokDisetujui').value
        }, 'modalSpbb');
      } else {
        await runMutation('spbb.create', {
          id_opd: $('spbbOpdSelect').value,
          kode_benda: $('spbbKarcisSelect').value,
          tgl_permintaan: $('spbbTglMinta').value,
          no_spbb: $('spbbNoInput').value,
          blok_diminta: $('spbbBlokDiminta').value,
          tgl_persetujuan: $('spbbTglSetuju').value,
          blok_disetujui: $('spbbBlokDisetujui').value,
          catatan: $('spbbCatatan').value
        }, 'modalSpbb');
      }
    });

    // Submit: Penyerahan BPPBBS/K
    $('formPenyerahan').addEventListener('submit', async e => {
      e.preventDefault();
      const ok = await runMutation('penyerahan.create', {
        id_spbb: $('srSpbbSelect').value,
        tgl_serah: $('srTglSerah').value,
        no_bukti_serah: $('srNoBukti').value,
        jumlah_blok: $('srJumlahBlok').value,
        seri_awal: $('srSeriAwal').value,
        seri_akhir: $('srSeriAkhir').value
      });
      if (ok) $('formPenyerahan').reset();
    });

    // Submit: Retur
    $('formRetur').addEventListener('submit', async e => {
      e.preventDefault();
      const kondisi = document.querySelector('input[name="rtKondisi"]:checked').value;
      const ok = await runMutation('retur.create', {
        id_serah_asal: $('rtSerahSelect').value,
        tgl_retur: $('rtTglRetur').value,
        no_bukti_retur: $('rtNoBukti').value,
        jumlah_blok: $('rtJumlahBlok').value,
        seri_awal: $('rtSeriAwal').value,
        seri_akhir: $('rtSeriAkhir').value,
        kondisi: kondisi,
        catatan: $('rtCatatan').value
      });
      if (ok) $('formRetur').reset();
    });

    // Submit: Setoran
    $('formSetoran').addEventListener('submit', async e => {
      e.preventDefault();
      await runMutation('setoran.update', {
        id_serah: $('setoranIdSerah').value,
        status_setoran: $('setoranStatusSelect').value,
        tgl_setoran: $('setoranTglInput').value,
        nominal_setoran: $('setoranNominalInput').value,
        no_bukti_setoran: $('setoranBuktiInput').value
      }, 'modalSetoran');
    });

    // Opname & Tutup Periode
    function collectOpnameItems() {
      return Array.from(document.querySelectorAll('#opnameInputTbody tr')).map(tr => ({
        kode_benda: tr.dataset.opnKode,
        saldo_buku_blok: Number(tr.dataset.opnBuku) || 0,
        stok_fisik_blok: Number(tr.querySelector('.opn-fisik-input').value) || 0,
        alasan_selisih: tr.querySelector('.opn-alasan-input').value
      }));
    }

    $('saveOpnameDraftBtn').addEventListener('click', () => runMutation('opname.save', {
      periode: $('opnamePeriodeInput').value,
      tgl_opname: $('opnameTanggalInput').value,
      tutup_periode: false,
      items: collectOpnameItems()
    }));

    $('tutupPeriodeBtn').addEventListener('click', () => {
      if (!confirm('Tutup periode tahun buku ' + STATE.tahun + ' dan teruskan saldo akhir ke tahun berikutnya?')) return;
      runMutation('opname.tutupPeriode', {
        periode: $('opnamePeriodeInput').value,
        tgl_opname: $('opnameTanggalInput').value,
        tahun_asal: STATE.tahun,
        items: collectOpnameItems(),
        rollover: STATE.boot.inventory
      });
    });

    // Laporan & Ekspor
    const export18Csv = () => {
      const headers = ['No', 'Kode', 'Nama Karcis', 'Kelompok', 'Tarif/Lbr', 'Isi/Blok', 'Awal Blok', 'Awal Nilai', 'Masuk Blok', 'Masuk Nilai', 'Bruto Blok', 'Retur Layak', 'Retur Rusak', 'Bersih Blok', 'Keluar Nilai', 'Akhir Blok', 'Akhir Nilai', 'Seri Akhir'];
      const rows = STATE.boot.inventory.map((i, idx) => [idx + 1, i.kode_benda, i.nama_karcis, i.kelompok, i.tarif_per_lembar, i.isi_per_blok, i.saldo_awal_blok, i.saldo_awal_nilai, i.masuk_blok, i.masuk_nilai, i.keluar_bruto_blok, i.retur_layak_blok, i.retur_rusak_blok, i.keluar_bersih_blok, i.keluar_bersih_nilai, i.saldo_akhir_blok, i.saldo_akhir_nilai, "'" + i.seri_tertinggi_terakhir]);
      downloadCsv(`SIRESO_Rekap18_${STATE.tahun}.csv`, headers, rows);
    };
    const exportOpdCsv = () => {
      const headers = ['ID OPD', 'Nama OPD', 'Koordinator', 'Bruto Blok', 'Retur Layak', 'Retur Rusak', 'Bersih Blok', 'Nilai Persediaan'];
      const rows = STATE.boot.opdRekap.map(o => [o.id_opd, o.nama_opd, o.nama_koordinator, o.bruto_blok, o.retur_layak_blok, o.retur_rusak_blok, o.bersih_blok, o.nilai_persediaan]);
      downloadCsv(`SIRESO_RekapOPD_${STATE.tahun}.csv`, headers, rows);
    };

    $('dashDownloadCsvBtn').addEventListener('click', export18Csv);
    $('exportPersediaanCsvBtn').addEventListener('click', export18Csv);
    $('dlRekap18CsvBtn').addEventListener('click', export18Csv);
    $('exportOpdCsvBtn').addEventListener('click', exportOpdCsv);
    $('dlOpdCsvBtn2').addEventListener('click', exportOpdCsv);

    $('previewRekap18Btn').addEventListener('click', previewRekap18);
    $('previewKartuStokBtn').addEventListener('click', () => previewKartuStok($('lapJenisSelect').value));
    $('previewRekapOpdBtn').addEventListener('click', () => {
      const html = `${buildKopSurat('REKAP OPD')}<div class="text-center mb-3"><strong>REKAP PENYERAHAN PER OPD (${STATE.tahun})</strong></div><table class="print-table"><thead><tr><th>OPD</th><th>Koordinator</th><th>Bruto</th><th>Retur Layak</th><th>Retur Rusak</th><th>Bersih</th><th>Nilai</th></tr></thead><tbody>${STATE.boot.opdRekap.map(o => `<tr><td>${esc(o.nama_opd)}</td><td>${esc(o.nama_koordinator)}</td><td class="text-end">${o.bruto_blok}</td><td class="text-end">${o.retur_layak_blok}</td><td class="text-end">${o.retur_rusak_blok}</td><td class="text-end"><strong>${o.bersih_blok}</strong></td><td class="text-end">${fmtRp(o.nilai_persediaan)}</td></tr>`).join('')}</tbody></table>`;
      openPrintPreview('Rekap Penyerahan per OPD', html, { aksi: 'CETAK_REKAP_OPD', refId: STATE.tahun, detail: 'Cetak Rekap OPD' });
    });
    $('previewOpnameBtn').addEventListener('click', () => {
      const html = `${buildKopSurat('HASIL OPNAME')}<div class="text-center mb-3"><strong>LAPORAN HASIL OPNAME FISIK (${STATE.tahun})</strong></div><table class="print-table"><thead><tr><th>Periode</th><th>Kode</th><th>Saldo Buku</th><th>Stok Fisik</th><th>Selisih</th><th>Alasan</th><th>Status</th></tr></thead><tbody>${STATE.boot.opnameList.map(o => `<tr><td>${esc(o.periode)}</td><td>${esc(o.kode_benda)}</td><td class="text-end">${o.saldo_buku_blok}</td><td class="text-end">${o.stok_fisik_blok}</td><td class="text-end">${o.selisih_blok}</td><td>${esc(o.alasan_selisih)}</td><td>${esc(o.status_tutup)}</td></tr>`).join('') || '<tr><td colspan="7" class="text-center">Belum ada data opname.</td></tr>'}</tbody></table>`;
      openPrintPreview('Laporan Hasil Opname Fisik', html, { aksi: 'CETAK_OPNAME', refId: STATE.tahun, detail: 'Cetak Laporan Opname' });
    });

    // Print Modal Actions
    $('previewPrintBtn').addEventListener('click', () => window.print());
    $('previewDownloadHtmlBtn').addEventListener('click', () => {
      const blob = new Blob([`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc($('previewModalTitle').textContent)}</title><style>body{font-family:'Times New Roman',serif;padding:24px;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #333;padding:6px;}</style></head><body>${$('previewPrintArea').innerHTML}</body></html>`], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'Dokumen_SIRESO.html';
      a.click();
    });

    // Master Tabs & CRUD
    document.querySelectorAll('[data-master-tab]').forEach(btn => {
      btn.addEventListener('click', () => { STATE.masterTab = btn.dataset.masterTab; renderMaster(); });
    });
    $('openMasterModalBtn').addEventListener('click', () => window.openMasterEdit(STATE.masterTab, ''));
    $('formMaster').addEventListener('submit', async e => {
      e.preventDefault();
      if (STATE.masterTab === 'karcis') {
        await runMutation('master.saveKarcis', {
          kode_benda: $('mKode').value,
          nama_karcis: $('mNama').value,
          kelompok: $('mKelompok').value,
          tarif_per_lembar: $('mTarif').value
        }, 'modalMaster');
      } else if (STATE.masterTab === 'opd') {
        await runMutation('master.saveOPD', {
          id_opd: $('mOpdId').value,
          nama_opd: $('mOpdNama').value,
          nama_koordinator_aktif: $('mOpdKoord').value,
          nip_koordinator: $('mOpdNip').value
        }, 'modalMaster');
      } else {
        await runMutation('master.savePejabat', {
          id_pejabat: $('mPjbId').value,
          peran_penandatangan: $('mPjbPeran').value,
          nama_pejabat: $('mPjbNama').value,
          nip: $('mPjbNip').value
        }, 'modalMaster');
      }
    });

    // Pengaturan, Rahasia & Migrasi Database
    $('formAppSettings').addEventListener('submit', e => {
      e.preventDefault();
      runMutation('settings.save', {
        INSTANSI_LENGKAP: $('setInstansi').value,
        ALAMAT_INSTANSI: $('setAlamat').value,
        BENDAHARA_NAMA: $('setBendaharaNama').value,
        BENDAHARA_NIP: $('setBendaharaNip').value
      });
    });

    $('formRahasia').addEventListener('submit', e => {
      e.preventDefault();
      runMutation('settings.saveRahasia', {
        ADMIN_EMAIL: $('rahAdminEmail').value,
        GOOGLE_CLIENT_ID: $('rahClientId').value
      });
    });

    $('migrasiScanBtn').addEventListener('click', () => runMigrasi('migrasi.scan'));
    $('migrasiRunBtn').addEventListener('click', () => {
      if (!confirm('Jalankan sinkronisasi data dari spreadsheet lama? Spreadsheet lama tidak akan diubah.')) return;
      runMigrasi('migrasi.run');
    });
  }

  async function runMigrasi(action) {
    const src = $('migrasiSourceInput').value.trim();
    if (!src) { showToast('Masukkan ID atau URL Spreadsheet lama.', true); return; }
    setBusy(true, action === 'migrasi.scan' ? 'Memindai spreadsheet sumber (Dry-Run)...' : 'Menjalankan sinkronisasi batch...');
    try {
      const res = await SiresoAPI.call(action, { sourceIdOrUrl: src });
      if (!res.success) { showToast(res.message, true); return; }
      const box = $('migrasiResultBox');
      box.classList.remove('d-none');
      box.innerHTML = `
        <div class="p-3 rounded-3" style="background:var(--bg-subtle); border:1px solid var(--border-color);">
          <div class="fw-bold mb-2">${res.data.dryRun ? 'Hasil Pindai (Simulasi Dry-Run)' : 'Hasil Sinkronisasi Nyata'} — Sumber: ${esc(res.data.sourceName)}</div>
          <div class="d-flex flex-wrap gap-2">
            ${res.data.results.map(r => `<span class="status-pill status-info">${esc(r.sheet)}: +${r.inserted} baru · ${r.updated} update · ${r.skipped} dilewati</span>`).join('')}
          </div>
        </div>
      `;
      showToast(res.message);
      if (!res.data.dryRun) await loadBootstrap(true);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function runMutation(action, data, modalIdToClose) {
    setBusy(true, 'Menyimpan transaksi...');
    try {
      const res = await SiresoAPI.call(action, data);
      if (!res.success) {
        showToast(res.message || 'Gagal memproses transaksi.', true);
        return false;
      }
      if (modalIdToClose) {
        const inst = bootstrap.Modal.getInstance($(modalIdToClose));
        if (inst) inst.hide();
      }
      showToast(res.message || 'Berhasil!');
      await loadBootstrap(true);
      return true;
    } catch (err) {
      showToast(err.message, true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    bindEvents();
    initAuthGate();
  });
})();
