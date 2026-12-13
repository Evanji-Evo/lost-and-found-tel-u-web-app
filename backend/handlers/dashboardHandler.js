const { sendJson } = require('../router');
const { sanitizeUser } = require('../authUtils');
const { enrichItem } = require('./itemsHandler');
const { getSortedJoinedClaims } = require('./claimsHandler');

function getDashboard(req, res, store) {
  const items = Object.values(store.state.items).map((item) =>
    enrichItem(item, store.state.claims, store.state.users)
  );
  const claims = getSortedJoinedClaims(store.state);
  const users = Object.values(store.state.users).map(sanitizeUser);

  const totalBarangTemuan = items.length;
  const tersedia = items.filter((item) => item.status === 'Tersedia').length;
  const menungguVerifikasi = claims.filter(
    (claim) => claim.status === 'Menunggu Verifikasi'
  ).length;
  const barangDikembalikan = items.filter(
    (item) => item.status === 'Barang Dikembalikan'
  ).length;

  return sendJson(res, 200, {
    success: true,
    data: {
      summary: {
        totalBarangTemuan,
        tersedia,
        menungguVerifikasi,
        barangDikembalikan,
        totalKlaim: claims.length,
      },
      items,
      claims,
      users,
    },
  });
}

module.exports = {
  getDashboard,
};
