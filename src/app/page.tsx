export default function Home() {
  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Domain Roulette Control Plane</h1>
      <p>This is a control plane for managing domain registrations.</p>
      <p>It does not serve visitor traffic.</p>
      <hr style={{ margin: "1rem 0" }} />
      <h2>Endpoints</h2>
      <ul>
        <li>
          <code>POST /api/sync</code> - Sync playlist and register domains
        </li>
        <li>
          <code>GET /api/health</code> - Health check
        </li>
      </ul>
    </main>
  );
}
