export function isRecruiter(user) {
  return user?.role === 'RECRUITER';
}

export function isInterviewer(user) {
  return user?.role === 'INTERVIEWER';
}

export function homePathFor(role) {
  return role === 'RECRUITER' ? '/dashboard' : '/applications';
}