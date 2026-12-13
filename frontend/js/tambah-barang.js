// Halaman Tambah Barang (frontend/tambah-barang.html)
(function () {
  const {
    httpRequest,
    showAlert,
    setFlashAlert,
    readImageAsDataUrl,
    requireAuth,
    initAppShell,
  } = window.LFCommon;

  let photoDataUrl = '';

  const photoInput = document.getElementById('addItemPhoto');
  const previewWrap = document.getElementById('addItemPhotoPreviewWrap');
  const previewImg = document.getElementById('addItemPhotoPreview');

  photoInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      photoDataUrl = '';
      previewWrap.classList.add('hidden');
      previewImg.src = '';
      return;
    }
    try {
      const dataUrl = await readImageAsDataUrl(file);
      photoDataUrl = dataUrl;
      previewImg.src = dataUrl;
      previewWrap.classList.remove('hidden');
    } catch (err) {
      showAlert(err.message, 'error');
    }
  });

  document.getElementById('btnClearAddPhoto').addEventListener('click', () => {
    photoDataUrl = '';
    photoInput.value = '';
    previewImg.src = '';
    previewWrap.classList.add('hidden');
  });

  document.getElementById('addItemPageForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btnSubmitAddItem');
    const payload = {
      namaBarang: document.getElementById('addItemTitle').value.trim(),
      kategori: document.getElementById('addItemCategory').value,
      lokasiDitemukan:
        document.getElementById('addItemLocation').value.trim() || 'Kampus Telkom University',
      deskripsi: document.getElementById('addItemDescription').value.trim(),
      foto: photoDataUrl,
    };

    submitBtn.disabled = true;
    try {
      const res = await httpRequest('POST', '/api/items', payload);
      setFlashAlert(res.message || 'Barang berhasil ditambahkan ke list.', 'success');
      window.location.href = './index.html';
    } catch (err) {
      showAlert(err.message, 'error');
      submitBtn.disabled = false;
    }
  });

  // Bootstrapping Halaman Tambah Barang
  (async function init() {
    initAppShell();
    try {
      await requireAuth();
    } catch (err) {
      showAlert(
        `${err.message}. Pastikan back-end HTTP server berjalan (npm start).`,
        'error'
      );
    }
  })();
})();
