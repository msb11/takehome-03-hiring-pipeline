function applicationScope(user) {
  if (user.role === 'RECRUITER') return {};
  if (user.role === 'INTERVIEWER') return { interviewers: { some: { userId: user.id } } };
  return { id: { in: [] } };
}

module.exports = { applicationScope };