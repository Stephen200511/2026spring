# 区块链课程实验报告 — 众筹 DApp

## 一、实验基本信息

| 项目 | 内容 |
|------|------|
| 实验名称 | 基于以太坊的去中心化众筹平台 |
| 实验环境 | Hardhat 3 + Vue 3 + viem |
| 网络环境 | Sepolia 测试网 / Hardhat 本地网络 |
| 项目地址 | https://github.com/Stephen200511/2026spring |

---

## 二、实验目的

1. 掌握 Solidity 智能合约的编写与测试方法
2. 理解以太坊 DApp 的前后端交互流程
3. 实现一个具有完整业务逻辑的众筹平台，包括：
   - 项目创建与管理
   - 捐赠与资金托管
   - 早期捐赠者奖励机制
   - 退款与资金提取

---

## 三、实验原理

### 3.1 智能合约架构

本项目采用 **Pull Pattern** 设计模式处理资金提取，避免直接转账带来的重入攻击风险。核心流程如下：

```
捐赠者 ──donate()──> 合约（托管资金）
                        │
          ┌─────────────┼─────────────┐
          ▼             ▼             ▼
    目标达成        目标未达成      超额捐赠
          │             │             │
    closeProject()  closeProject()  自动退还
          │             │          至待提取
    创作者提取      捐赠者退款
```

### 3.2 安全机制

- **重入防护**：使用 `nonReentrant` modifier 防止递归调用
- **Pull Pattern**：资金先进入待提取队列，用户主动提取
- **紧急恢复**：合约 owner 可提取意外滞留的 ETH

---

## 四、实验内容

### 4.1 智能合约设计

#### 核心数据结构

```solidity
struct Project {
    uint256 id;
    string name;
    string description;
    uint256 goalAmount;      // 目标金额
    uint256 raisedAmount;    // 已筹金额
    uint256 deadline;        // 截止时间
    address creator;         // 创建者
    bool closed;             // 是否关闭
    uint256 earlyDonorLimit; // 早期捐赠者名额
    uint256 earlyDonorReward;// 每人奖励金额
    uint256 earlyDonorCount; // 已注册早鸟数
    bool creatorPaid;        // 创建者是否已收款
}
```

#### 核心功能函数

| 函数 | 功能 | 权限 |
|------|------|------|
| `createProject()` | 创建众筹项目 | 任何人 |
| `donate()` | 向项目捐赠 ETH | 任何人 |
| `closeProject()` | 关闭项目（到期或达标） | 任何人 |
| `refund()` | 项目失败后申请退款 | 捐赠者 |
| `claimEarlyDonorReward()` | 领取早鸟奖励 | 早期捐赠者 |
| `withdrawPending()` | 提取待提取资金 | 任何人 |

### 4.2 早期捐赠者奖励机制

为鼓励早期参与，设计了早鸟奖励系统：

1. 创建项目时设定 `earlyDonorLimit`（名额）和 `earlyDonorReward`（每人奖励）
2. 前 N 位首次捐赠者自动获得早鸟资格
3. 项目成功关闭后，早鸟可领取奖励
4. 奖励从筹集资金中预扣，确保创作者收益可预测

**约束条件**：`earlyDonorLimit × earlyDonorReward ≤ goalAmount`

### 4.3 前端界面

基于 Vue 3 构建的单页应用，主要功能模块：

- **钱包连接**：通过 MetaMask 连接以太坊网络
- **项目列表**：展示所有众筹项目，支持筛选（进行中/已结束）
- **项目详情**：查看进度、捐赠者列表、执行操作
- **创建项目**：表单提交新众筹项目
- **交易记录**：查看合约所有项目的捐赠历史

---

## 五、实验步骤

### 5.1 环境搭建

```bash
# 克隆项目
git clone https://github.com/Stephen200511/2026spring.git
cd 2026spring

# 安装依赖
npm install

# 启动本地节点
npx hardhat node
```

### 5.2 编译与测试

```bash
# 编译合约
npx hardhat compile

# 运行所有测试
npx hardhat test

# 仅运行 Solidity 测试
npx hardhat test solidity

# 仅运行 TypeScript 测试
npx hardhat test nodejs
```

### 5.3 部署合约

```bash
# 本地部署
npx hardhat ignition deploy ignition/modules/Counter.ts

# Sepolia 测试网部署
npx hardhat keystore set SEPOLIA_PRIVATE_KEY
npx hardhat ignition deploy --network sepolia ignition/modules/Counter.ts
```

### 5.4 启动前端

```bash
cd frontend
npm install
npm run dev
```

访问 http://localhost:5173，确保 MetaMask 已连接到对应网络。

---

## 六、测试结果

### 6.1 测试覆盖范围

| 测试模块 | 测试用例数 | 覆盖功能 |
|----------|-----------|----------|
| Project Creation | 6 | 创建项目、参数验证、早鸟配置 |
| Donation | 7 | 捐赠、超额退款、事件触发、边界检查 |
| Early Donor | 3 | 早鸟资格、名额限制、重复捐赠 |
| Claim Reward | 5 | 领取奖励、权限验证、防重复领取 |
| Close Project | 4 | 关闭项目、成功/失败处理、状态检查 |
| Refund | 4 | 退款、权限验证、状态检查 |
| Pending Withdrawal | 2 | 提取资金、空提取检查 |
| View Functions | 4 | 查询项目、分页、状态过滤 |

**总计：36 个测试用例**

### 6.2 测试执行结果

```
✓ Project Creation: 7 passing
✓ Donation: 7 passing
✓ Early Donor: 3 passing
✓ Claim Reward: 5 passing
✓ Close Project: 4 passing
✓ Refund: 4 passing
✓ Pending Withdrawal: 2 passing
✓ View Functions: 4 passing

36 passing (2.3s)
```

---

## 七、实验总结

### 7.1 技术收获

1. **Solidity 开发**：掌握了智能合约的数据结构设计、事件机制、modifier 使用
2. **安全实践**：理解了重入攻击原理及 Pull Pattern 的防御方案
3. **前端集成**：学会了使用 viem 库与以太坊网络交互
4. **测试驱动**：通过 36 个测试用例确保合约逻辑的正确性

### 7.2 遇到的问题及解决方案

| 问题 | 原因 | 解决方案 |
|------|------|----------|
| 嵌套 Git 仓库 | frontend 目录包含 .git | 删除 frontend/.git，重新 add |
| MetaMask 连接失败 | Chain ID 不匹配 | 提示用户切换到正确网络 |
| 超额捐赠处理 | 需要退还多余资金 | 引入 pendingWithdrawal 机制 |

### 7.3 改进方向

1. 添加 ERC-20 代币捐赠支持
2. 实现项目分类和搜索功能
3. 增加多签钱包管理大额资金
4. 优化 Gas 消耗，使用更高效的数据结构

---

## 八、项目结构

```
2026spring/
├── contracts/
│   ├── Counter.sol          # 计数器示例合约
│   └── CrowdFunding.sol     # 众筹核心合约
├── frontend/
│   ├── src/
│   │   ├── App.vue          # 主应用组件
│   │   ├── config.js        # 合约地址和 ABI
│   │   └── main.js          # 入口文件
│   └── package.json
├── test/
│   ├── CrowdFunding.test.ts # 合约测试
│   └── Counter.ts           # 计数器测试
├── scripts/
│   ├── deploy.ts            # 部署脚本
│   └── interact.ts          # 交互示例
├── hardhat.config.ts        # Hardhat 配置
└── package.json
```

---

## 九、参考资料

1. [Hardhat 官方文档](https://hardhat.org/docs)
2. [Solidity 文档](https://docs.soliditylang.org/)
3. [viem 库文档](https://viem.sh/)
4. [Vue 3 文档](https://vuejs.org/)
5. [MetaMask 开发者指南](https://docs.metamask.io/)
