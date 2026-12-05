# Arb Proof

[Open the live checker](https://ivan123451.github.io/arb-proof/) · Base mainnet · No wallet · No trading

Arb Proof estimates a round trip from native USDC into a Base token on one DEX and back into native USDC on the other. It uses exact token contract addresses and actual quoted quantities, not a spread between two displayed prices.

## Use it

1. Load a public contract address (e.g. **Load WETH example**) or enter your own token contract on Base. Do not enter a wallet address or secret.
2. Enter the starting USDC amount, estimated network cost for the complete round trip (including L1 data fees and approvals if applicable), other costs, and an exit buffer. Leave the network cost blank if you only know the quotes. Enter zero only to intentionally model zero network costs.
3. Select at least two route venues and click **Check round trip**. Inspect the checks per pool and the block. The JSON download includes all selected comparisons and evidence, not just the first cards on the page.

The site reads Base via your selected public RPC. The RPC receives the contract, trade sizes and normal connection metadata. The browser does not store submitted inputs or connect a wallet. No ads or analytics are installed by this project.

## Calculation

- Buy and sell are exact-input reads (`eth_call`) at one pinned Base block number. The engine verifies chain ID, block age and re-reads the block hash. This catches observed snapshot changes, not all RPC inconsistencies.
- The best quoted buy on each venue determines the exact quantity quoted for sale on each other selected venue. Direct pairs only; this is not an exhaustive optimizer. Two venues listed as evidence only never enter the ranking.
- `net = quoted exit − original USDC − entered total network cost − entered extras − exit buffer`. The exit buffer is applied once to quoted USDC out, rounded up to a micro-USDC. Pool fees and pool price impact are embedded in quotes and not subtracted twice.
- Missing exit, unknown candidate read, or unknown network cost gives `unverified` and no net figure. A positive estimate is **not** a tradability or arbitrage verdict. Pool views do not prove transfers, sell permissions, taxes, allowance, balance, sequential inclusion, MEV protection or atomic execution. The software does not simulate a wallet or execute transactions.

## Machine-readable results

Each JSON result includes block number (hex), hash, epoch milliseconds, both venue directions, pool checks, raw decimal strings and `executionVerified: false`. Monetary fields and USDC quote outputs use raw units (6 decimals); token quantities use `token.decimals` when available. `bufferBps` is basis points. `quoterGasUnits` is the Uniswap quoter's internal estimate, not the transaction's total gas bill. No personal wallets or credentials are required.

## Base coverage

- **Uniswap V3:** direct fee tiers 100/500/3000/10000 ppm. **Aerodrome Classic:** stable and volatile. **PancakeSwap V3:** direct fee tiers 100/500/2500/10000 ppm.
- **QuickSwap V4:** standard Algebra direct pools, not custom deployers. **Solidly V3:** direct tick spacings 1/10/50; reject partial fills. **ElfomoFi:** direct USDC pairs using the default quote caller/partner. Quotes may vary by caller.
- **Metric v1:** one curated WETH/USDC pool; uses a public sample sender/recipient, not a user wallet. No claim of full Metric pool coverage. **LunarBase:** native ETH/USDC pool for WETH inputs with an explicit one-for-one wrap/unwrap step; the entered cost must include that step. A pool can return zero when unavailable for the sampled block.
- **Hanji Protocol:** WETH/USDC book depth only; no priced route in the ranking. **Kipseli:** indicative unsigned quotes only; the signed route is not verified. Both are returned in `venueEvidence` with `ranked: false`.

## Run locally

Requires a browser; Node 22+ is only for tests. No dependencies or secret config.

```sh
node --test
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open `http://127.0.0.1:8080`. Use PublicNode for local testing if the Base public RPC rejects the local browser origin.

Sources: [Uniswap](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments), [Aerodrome](https://github.com/aerodrome-finance/contracts), [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses), [PancakeSwap V3](https://developer.pancakeswap.finance/contracts/v3/addresses), [QuickSwap Quoter ABI](https://sourcify.dev/server/v2/contract/8453/0x23E0583a3a000d567bB3848115065c1890D87fb5?fields=abi), [Solidly pool ABI](https://sourcify.dev/server/v2/contract/8453/0x551a0e3D267bEa87048F08Cc94cc6035Ad99221b?fields=abi), [LunarBase](https://github.com/Lunarbase-Lab/LunarBaseIntegrations), [ElfomoFi](https://docs.elfomo.fi/integration/), [Metric SDK](https://github.com/Metricxyz/sdk), [Hanji](https://docs.hanji.io/for-developers/liquidity-source-integration), [Kipseli](https://docs.kipseli.capital/index.md).
