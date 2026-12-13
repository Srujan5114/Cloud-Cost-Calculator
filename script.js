// USD rates for ap-south-1 (Mumbai). A * in a label means unverified.
const HOURS = 730; // hours in a month
const EC2 = { "t3.micro": 0.0112, "t3.small": 0.0224, "t3.medium": 0.0448, "t3.large": 0.0896 };
const over = (used, free) => Math.max(0, used - free);

// use = [id, label, default], rates = [id, label, price]
// cost(v, h, m) returns [specification, cost] pairs; h = hours running, m = months
const services = [
  { id: "ec2", cat: "Compute", name: "EC2 (virtual servers)",
    use: [["type", "Instance type", "t3.micro"], ["count", "Instances", 2], ["disk", "Disk each (GB)", 8], ["ips", "Public IPv4 each", 1]],
    rates: [["diskRate", "Disk $/GB-month", 0.0912], ["ipRate", "IPv4 $/hour", 0.005]],
    cost: (v, h, m) => [[`${v.count} x ${v.type}`, v.count * EC2[v.type] * h], ["Disks", v.count * v.disk * v.diskRate * m], ["Public IPv4", v.count * v.ips * v.ipRate * h]] },
  { id: "asg", cat: "Compute", name: "Auto Scaling", use: [], rates: [],
    cost: () => [["Free; you pay for the instances", 0]] },
  { id: "lambda", cat: "Compute", name: "Lambda (serverless functions)",
    use: [["req", "Requests (millions)", 3], ["ms", "Average duration (ms)", 200], ["mem", "Memory (MB)", 512]],
    rates: [["reqRate", "$ per million requests *", 0.2], ["gbsRate", "$ per GB-second *", 0.0000166667]],
    cost: (v, h, m) => [["Requests", over(v.req, 1) * v.reqRate * m], ["Run time", over(v.req * 1e6 * v.ms / 1000 * v.mem / 1024, 400000) * v.gbsRate * m]] },
  { id: "fargate", cat: "Compute", name: "Fargate (containers)",
    use: [["tasks", "Tasks", 1], ["cpu", "vCPU each", 0.5], ["ram", "Memory each (GB)", 1]],
    rates: [["cpuRate", "$ per vCPU-hour", 0.04256], ["ramRate", "$ per GB-hour", 0.004655]],
    cost: (v, h) => [["vCPU", v.tasks * v.cpu * v.cpuRate * h], ["Memory", v.tasks * v.ram * v.ramRate * h]] },

  { id: "s3", cat: "Storage", name: "S3 (object storage)",
    use: [["gb", "Stored (GB)", 50], ["put", "Uploads (thousands)", 10], ["get", "Downloads (thousands)", 100]],
    rates: [["gbRate", "$/GB-month", 0.025], ["putRate", "$ per 1,000 uploads", 0.005], ["getRate", "$ per 1,000 downloads", 0.0004]],
    cost: (v, h, m) => [["Storage", v.gb * v.gbRate * m], ["Upload requests", v.put * v.putRate * m], ["Download requests", v.get * v.getRate * m]] },
  { id: "ebs", cat: "Storage", name: "EBS (extra disks)",
    use: [["gb", "Extra gp3 storage (GB)", 50]], rates: [["rate", "$/GB-month", 0.0912]],
    cost: (v, h, m) => [["Storage", v.gb * v.rate * m]] },
  { id: "efs", cat: "Storage", name: "EFS (shared files)",
    use: [["gb", "Stored (GB)", 5], ["read", "Read (GB)", 10], ["write", "Written (GB)", 2]],
    rates: [["gbRate", "$/GB-month *", 0.33], ["readRate", "Read $/GB *", 0.03], ["writeRate", "Write $/GB *", 0.06]],
    cost: (v, h, m) => [["Storage", v.gb * v.gbRate * m], ["Reads", v.read * v.readRate * m], ["Writes", v.write * v.writeRate * m]] },

  { id: "rds", cat: "Database", name: "RDS MySQL",
    use: [["count", "db.t3.micro instances", 1], ["gb", "Storage each (GB)", 20]],
    rates: [["rate", "$/hour (approx.) *", 0.025], ["gbRate", "$/GB-month *", 0.131]],
    cost: (v, h, m) => [["Instances", v.count * v.rate * h], ["Storage", v.count * v.gb * v.gbRate * m]] },
  { id: "dynamo", cat: "Database", name: "DynamoDB (NoSQL database)",
    use: [["read", "Read units (millions)", 5], ["write", "Write units (millions)", 1], ["gb", "Stored (GB)", 5]],
    rates: [["readRate", "$ per million reads *", 0.142], ["writeRate", "$ per million writes *", 0.71], ["gbRate", "$/GB-month *", 0.285]],
    cost: (v, h, m) => [["Reads", v.read * v.readRate * m], ["Writes", v.write * v.writeRate * m], ["Storage", over(v.gb, 25) * v.gbRate * m]] },
  { id: "cache", cat: "Database", name: "ElastiCache (Redis cache)",
    use: [["count", "cache.t3.micro nodes", 1]], rates: [["rate", "$/hour", 0.021]],
    cost: (v, h) => [["Nodes", v.count * v.rate * h]] },

  { id: "alb", cat: "Networking", name: "Application Load Balancer",
    use: [["count", "Load balancers", 1], ["lcu", "Average LCUs", 1], ["ips", "Public IPv4 each", 2]],
    rates: [["rate", "ALB $/hour", 0.0239], ["lcuRate", "LCU $/hour", 0.008], ["ipRate", "IPv4 $/hour", 0.005]],
    cost: (v, h) => [["ALB hours", v.count * v.rate * h], ["Capacity units", v.count * v.lcu * v.lcuRate * h], ["Public IPv4", v.count * v.ips * v.ipRate * h]] },
  { id: "nat", cat: "Networking", name: "NAT Gateway",
    use: [["count", "Gateways", 1], ["gb", "Data processed (GB)", 10]],
    rates: [["rate", "$/hour", 0.056], ["gbRate", "$/GB", 0.056], ["ipRate", "IPv4 $/hour", 0.005]],
    cost: (v, h, m) => [["Gateway hours", v.count * v.rate * h], ["Data processed", v.gb * v.gbRate * m], ["Public IPv4", v.count * v.ipRate * h]] },
  { id: "r53", cat: "Networking", name: "Route 53 (DNS)",
    use: [["zones", "Hosted zones", 1], ["queries", "Queries (millions)", 1]],
    rates: [["zoneRate", "$ per zone-month *", 0.5], ["queryRate", "$ per million queries *", 0.4]],
    // Zones are billed per calendar month, not by the hour
    cost: (v, h, m) => [["Hosted zones", v.zones * v.zoneRate * Math.ceil(m - 0.001)], ["Queries", v.queries * v.queryRate * m]] },
  { id: "cdn", cat: "Networking", name: "CloudFront (CDN)",
    use: [["gb", "Data delivered (GB)", 100], ["req", "Requests (millions)", 1]],
    rates: [["gbRate", "$/GB *", 0.109], ["reqRate", "$ per million requests *", 1.2]],
    cost: (v, h, m) => [["Data delivered", over(v.gb, 1024) * v.gbRate * m], ["Requests", over(v.req, 10) * v.reqRate * m]] },
  { id: "transfer", cat: "Networking", name: "Data transfer out",
    use: [["gb", "To the internet (GB)", 10]], rates: [["rate", "$/GB after 100 GB free", 0.1093]],
    cost: (v, h, m) => [["Data out", over(v.gb, 100) * v.rate * m]] },
  { id: "api", cat: "Networking", name: "API Gateway (HTTP API)",
    use: [["req", "Requests (millions)", 3]], rates: [["rate", "$ per million *", 1.05]],
    cost: (v, h, m) => [["Requests", v.req * v.rate * m]] },

  { id: "cw", cat: "Monitoring and messaging", name: "CloudWatch",
    use: [["gb", "Logs ingested (GB)", 5], ["metrics", "Custom metrics", 0], ["alarms", "Alarms", 2]],
    rates: [["gbRate", "Logs $/GB", 0.67], ["metricRate", "$ per metric-month *", 0.3], ["alarmRate", "$ per alarm-month *", 0.1]],
    cost: (v, h, m) => [["Logs", over(v.gb, 5) * v.gbRate * m], ["Metrics", over(v.metrics, 10) * v.metricRate * m], ["Alarms", over(v.alarms, 10) * v.alarmRate * m]] },
  { id: "sqs", cat: "Monitoring and messaging", name: "SQS (queues)",
    use: [["req", "Requests (millions)", 2]], rates: [["rate", "$ per million *", 0.4]],
    cost: (v, h, m) => [["Requests", over(v.req, 1) * v.rate * m]] },
  { id: "sns", cat: "Monitoring and messaging", name: "SNS (notifications)",
    use: [["req", "Publishes (millions)", 2]], rates: [["rate", "$ per million *", 0.5]],
    cost: (v, h, m) => [["Publishes", over(v.req, 1) * v.rate * m]] },
  { id: "iam", cat: "Security", name: "IAM (users and roles)", use: [], rates: [],
    cost: () => [["Free", 0]] },
  { id: "secrets", cat: "Security", name: "Secrets Manager",
    use: [["count", "Secrets", 2]], rates: [["rate", "$ per secret-month *", 0.4]],
    cost: (v, h, m) => [["Secrets", v.count * v.rate * m]] }
];

const presets = {
  web: ["ec2", "asg", "iam", "alb", "efs", "rds", "r53", "transfer"],
  static: ["s3", "cdn", "r53"],
  serverless: ["lambda", "api", "dynamo", "cw", "iam"],
  none: []
};

const $ = id => document.getElementById(id);
const form = $("form");
const money = n => `$${n.toFixed(2)}`;
let report = [];

function field(service, [id, text, value]) {
  const options = id === "type"
    ? `<select data-key="type">${Object.keys(EC2).map(t => `<option>${t}</option>`).join("")}</select>`
    : `<input type="number" min="0" step="any" data-key="${id}" value="${value}">`;
  return `<label>${text}${options}</label>`;
}

for (const cat of new Set(services.map(s => s.cat))) {
  const group = document.createElement("section");
  group.innerHTML = `<h3>${cat}</h3>` + services.filter(s => s.cat === cat).map(s => `
    <div class="card service" data-id="${s.id}">
      <label class="head"><input type="checkbox"> ${s.name} <span></span></label>
      <div class="body">
        ${s.use.map(f => field(s, f)).join("")}
        ${s.rates.length ? `<details><summary>Edit rates</summary>${s.rates.map(f => field(s, f)).join("")}</details>` : ""}
      </div>
    </div>`).join("");
  form.appendChild(group);
}

const box = id => form.querySelector(`[data-id="${id}"]`);
const num = input => Math.max(0, Number(input.value) || 0);

function calculate() {
  const calendar = num($("duration")) * Number($("unit").value);
  const hours = calendar * Math.min(24, num($("perDay"))) / 24;
  const months = calendar / HOURS;
  let total = 0;
  let rows = "";
  report = [["Service", "Specification", "USD"]];

  for (const s of services) {
    const card = box(s.id);
    const on = card.querySelector(".head input").checked;
    card.classList.toggle("on", on);
    const price = card.querySelector(".head span");
    price.textContent = "";
    if (!on) continue;

    const values = {};
    card.querySelectorAll("[data-key]").forEach(el => {
      values[el.dataset.key] = el.dataset.key === "type" ? el.value : num(el);
    });
    const lines = s.cost(values, hours, months);
    const subtotal = lines.reduce((sum, [, cost]) => sum + cost, 0);
    total += subtotal;
    price.textContent = money(subtotal);
    rows += `<tr class="name"><td>${s.name}</td><td>${money(subtotal)}</td></tr>`;
    for (const [spec, cost] of lines) {
      rows += `<tr><td>${spec}</td><td>${money(cost)}</td></tr>`;
      report.push([s.name, spec, cost.toFixed(2)]);
    }
  }

  report.push(["Total", "", total.toFixed(2)]);
  $("breakdown").innerHTML = rows || "<tr><td>Tick a service to begin</td></tr>";
  $("total").textContent = money(total);
}

function usePreset(name) {
  services.forEach(s => box(s.id).querySelector(".head input").checked = presets[name].includes(s.id));
  calculate();
}

document.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => usePreset(b.dataset.preset));

$("search").oninput = () => {
  const term = $("search").value.trim().toLowerCase();
  form.querySelectorAll("section").forEach(group => {
    const cat = group.querySelector("h3").textContent.toLowerCase();
    let shown = 0;
    group.querySelectorAll(".service").forEach(card => {
      card.hidden = !(cat.includes(term) || card.querySelector(".head").textContent.toLowerCase().includes(term));
      if (!card.hidden) shown++;
    });
    group.hidden = shown === 0;
  });
};

$("csv").onclick = () => {
  const text = report.map(row => row.map(cell => `"${cell}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = "cost-estimate.csv";
  link.click();
  URL.revokeObjectURL(link.href);
};

document.querySelector("main").addEventListener("input", e => { if (e.target.id !== "search") calculate(); });
form.addEventListener("submit", e => e.preventDefault());
usePreset("web");
