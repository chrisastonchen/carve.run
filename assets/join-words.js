/// "Ray Chen" → "raychen" (plan.js usernameFrom is the same); "" without 3 letters or numbers.
export function usernameFrom(name) {
  const plain = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return plain.length >= 3 ? plain.slice(0, 18) : "";
}
