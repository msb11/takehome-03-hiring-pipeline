function shapePanel(rows) {
  return rows.map((row) => ({
    userId: row.user.id,
    name: row.user.name,
    email: row.user.email,
    isActive: row.user.isActive,
    assignedAt: row.assignedAt,
  }));
}

module.exports = { shapePanel };