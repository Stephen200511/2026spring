const { createPublicClient, custom, formatEther } = require('viem');

const CONTRACT_ADDRESS = "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512";

const CONTRACT_ABI = [
  {"inputs":[],"name":"projectCount","outputs":[{"internalType":"uint256","name":"","type":"uint256"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"id","type":"uint256"}],"name":"getProject","outputs":[{"components":[{"internalType":"uint256","name":"id","type":"uint256"},{"internalType":"string","name":"name","type":"string"},{"internalType":"string","name":"description","type":"string"},{"internalType":"uint256","name":"goalAmount","type":"uint256"},{"internalType":"uint256","name":"raisedAmount","type":"uint256"},{"internalType":"uint256","name":"deadline","type":"uint256"},{"internalType":"address","name":"creator","type":"address"},{"internalType":"bool","name":"closed","type":"bool"},{"internalType":"uint256","name":"earlyDonorLimit","type":"uint256"},{"internalType":"uint256","name":"earlyDonorReward","type":"uint256"},{"internalType":"uint256","name":"earlyDonorRewardPool","type":"uint256"},{"internalType":"uint256","name":"earlyDonorCount","type":"uint256"},{"internalType":"bool","name":"rewardPoolClaimed","type":"bool"},{"internalType":"bool","name":"creatorPaid","type":"bool"}],"internalType":"struct CrowdFunding.Project","name":"","type":"tuple"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"projectId","type":"uint256"},{"internalType":"uint256","name":"offset","type":"uint256"},{"internalType":"uint256","name":"limit","type":"uint256"}],"name":"getDonations","outputs":[{"components":[{"internalType":"address","name":"donor","type":"address"},{"internalType":"uint256","name":"amount","type":"uint256"},{"internalType":"uint256","name":"timestamp","type":"uint256"}],"internalType":"struct CrowdFunding.Donation[]","name":"donations","type":"tuple[]"},{"internalType":"uint256","name":"total","type":"uint256"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"projectId","type":"uint256"},{"internalType":"uint256","name":"offset","type":"uint256"},{"internalType":"uint256","name":"limit","type":"uint256"}],"name":"getProjectDonors","outputs":[{"internalType":"address[]","name":"donors","type":"address[]"},{"internalType":"uint256[]","name":"amounts","type":"uint256[]"},{"internalType":"uint256","name":"total","type":"uint256"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"projectId","type":"uint256"},{"internalType":"address","name":"donor","type":"address"}],"name":"isEarlyDonor","outputs":[{"internalType":"bool","name":"","type":"bool"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"projectId","type":"uint256"},{"internalType":"address","name":"donor","type":"address"}],"name":"getDonorTotal","outputs":[{"internalType":"uint256","name":"","type":"uint256"}],"stateMutability":"view","type":"function"},
  {"inputs":[{"internalType":"uint256","name":"projectId","type":"uint256"}],"name":"isProjectOngoing","outputs":[{"internalType":"bool","name":"","type":"bool"}],"stateMutability":"view","type":"function"}
];

async function main() {
  const http = require('http');

  // Get chain ID
  const chainId = await new Promise((resolve) => {
    const data = JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 });
    const req = http.request({ hostname: '127.0.0.1', port: 8545, method: 'POST', headers: { 'Content-Type': 'application/json' } }, res => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => resolve(parseInt(JSON.parse(body).result, 16)));
    });
    req.write(data);
    req.end();
  });

  const client = createPublicClient({
    chain: { id: chainId, name: 'Hardhat', nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } } },
    transport: custom({ request: ({ method, params }) => new Promise((resolve, reject) => {
      const data = JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 });
      const req = http.request({ hostname: '127.0.0.1', port: 8545, method: 'POST', headers: { 'Content-Type': 'application/json' } }, res => {
        let body = '';
        res.on('data', d => body += d);
        res.on('end', () => { const r = JSON.parse(body); if (r.error) reject(r.error); else resolve(r.result); });
      });
      req.on('error', reject);
      req.write(data);
      req.end();
    }) })
  });

  // Get project count
  const count = await client.readContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'projectCount'
  });

  console.log(`\n=== 合约信息 ===`);
  console.log(`合约地址: ${CONTRACT_ADDRESS}`);
  console.log(`项目总数: ${count}`);

  // Get all projects and their donations
  for (let i = 1; i <= Number(count); i++) {
    const p = await client.readContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'getProject',
      args: [BigInt(i)]
    });

    const ongoing = await client.readContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'isProjectOngoing',
      args: [BigInt(i)]
    });

    const deadline = new Date(Number(p.deadline) * 1000).toLocaleString();

    console.log(`\n--- 项目 #${p.id} ---`);
    console.log(`名称: ${p.name}`);
    console.log(`描述: ${p.description}`);
    console.log(`目标: ${formatEther(p.goalAmount)} ETH`);
    console.log(`已筹: ${formatEther(p.raisedAmount)} ETH`);
    console.log(`截止: ${deadline}`);
    console.log(`创建者: ${p.creator}`);
    console.log(`状态: ${p.closed ? '已关闭' : (ongoing ? '进行中' : '已结束')}`);
    console.log(`早鸟名额: ${p.earlyDonorLimit} (已用 ${p.earlyDonorCount})`);
    console.log(`每人奖励: ${formatEther(p.earlyDonorReward)} ETH`);
    console.log(`创建者已收款: ${p.creatorPaid ? '是' : '否'}`);

    // Get donations
    const [donations, total] = await client.readContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'getDonations',
      args: [BigInt(i), 0n, 1000n]
    });

    console.log(`\n捐赠记录 (${total} 笔):`);
    if (donations.length === 0) {
      console.log('  暂无捐赠');
    } else {
      for (let j = 0; j < donations.length; j++) {
        const d = donations[j];
        const isEarly = await client.readContract({
          address: CONTRACT_ADDRESS,
          abi: CONTRACT_ABI,
          functionName: 'isEarlyDonor',
          args: [BigInt(i), d.donor]
        });
        const time = new Date(Number(d.timestamp) * 1000).toLocaleString();
        console.log(`  ${j+1}. ${d.donor} 捐赠 ${formatEther(d.amount)} ETH (${time})${isEarly ? ' [早鸟]' : ''}`);
      }
    }

    // Get donor totals
    const [donors, amounts, donorCount] = await client.readContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'getProjectDonors',
      args: [BigInt(i), 0n, 1000n]
    });

    if (donorCount > 0) {
      console.log(`\n捐赠者汇总 (${donorCount} 人):`);
      for (let j = 0; j < donors.length; j++) {
        console.log(`  ${donors[j]}: ${formatEther(amounts[j])} ETH`);
      }
    }
  }
}

main().catch(console.error);
