const RAILWAY_URL = "https://backboard.railway.app/graphql/v2";

async function gql(token, query, variables = {}) {
  const res = await fetch(RAILWAY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) return null;
  return json.data;
}

export async function getLogsForService(serviceId, startTime, endTime, token) {
  const t = token || process.env.RAILWAY_API_TOKEN;
  const data = await gql(t, `
    query($serviceId: String!) {
      logs(serviceId: $serviceId, first: 500) {
        edges { node { timestamp message level } }
      }
    }
  `, { serviceId });
  if (!data) return [];
  return (data.logs?.edges || []).map(({ node }) => ({
    serviceId,
    level: node.level,
    message: node.message,
    timestamp: node.timestamp,
  }));
}

export async function restartService(serviceId, token) {
  const t = token || process.env.RAILWAY_API_TOKEN;
  const data = await gql(t, `
    mutation($serviceId: String!) { serviceInstanceRestart(serviceId: $serviceId) }
  `, { serviceId });
  if (!data) return false;
  console.log(`[railway] Restarted ${serviceId}`);
  return true;
}
