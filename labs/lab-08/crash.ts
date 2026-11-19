interface User { id: number; profile?: { email: string } }

function loadUser(id: number): User {
  return { id }; // profile is missing
}

function getEmailDomain(user: User): string {
  return user.profile!.email.split('@')[1]; // TypeError here
}

function sendWelcome(id: number) {
  const user = loadUser(id);
  const domain = getEmailDomain(user);
  console.log(`Sending welcome to domain ${domain}`);
}

function processBatch(ids: number[]) {
  for (const id of ids) sendWelcome(id);
}

processBatch([1, 2, 3]);