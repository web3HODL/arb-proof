# Arb Proof

[Open the live checker](https://ivan123451.github.io/arb-proof/) · Base mainnet · No wallet · No trading

Arb Proof estimates a round trip from native USDC into a Base token on one DEX and back into native USDC on the other. It uses exact token contract addresses and actual quoted quantities, not a spread between two displayed prices.

## Use it

1. Load a public contract address (e.g. **Load WETH example**) or enter your own token contract on Base. Do not enter a wallet address or secret.
2. Enter the starting USDC amount, estimated network cost for the complete round trip (including L1 data fees and approvals if applicable), other costs, and an exit buffer. Leave the network cost blank if you only know the quotes. Enter zero only to intentionally model zero network costs.
3. Click **Check round trip**. Inspect both directions, the checks per pool, and the block. The JSON download is useful for independent inspection or agent workflows.

The site reads Base via your selected public RPC. The RPC receives the contract, trade sizes and normal connection metadata. The browser does not store submitted inputs or connect a wallet. No ads or analytics are installed by this project.

## Calculation

- Buy and sell are exact-input reads (`eth_call`) at one pinned Base block number. The engine verifies chain ID, block age and re-reads the block hash. This catches observed snapshot changes, not all RPC inconsistencies.
- Direct pools only: Uniswap V3 fee tiers 100/500/3000/10000 ppm and Aerodrome Classic stable/volatile pools, across each direction. The best quoted buy determines the exact quantity fed to the other DEX. This is not an exhaustive optimizer for exotic tokens or routes.
- `net = quoted exit − original USDC − entered total network cost − entered extras − exit buffer`. The exit buffer is applied once to quoted USDC out, rounded up to a micro-USDC. Pool fees and pool price impact are embedded in quotes and not subtracted twice.
- Missing exit, unknown candidate read, or unknown network cost gives `unverified` and no net figure. A positive estimate is **not** a tradability or arbitrage verdict. Pool views do not prove transfers, sell permissions, taxes, allowance, balance, sequential inclusion, MEV protection or atomic execution. The software does not simulate a wallet or execute transactions.

## Machine-readable results

Each JSON result includes block number (hex), hash, epoch milliseconds, both venue directions, pool checks, raw decimal strings and `executionVerified: false`. Monetary fields and USDC quote outputs use raw units (6 decimals); token quantities use `token.decimals` when available. `bufferBps` is basis points. `quoterGasUnits` is the Uniswap quoter's internal estimate, not the transaction's total gas bill. No personal wallets or credentials are required.

## Run locally

Requires a browser; Node 22+ is only for tests. No dependencies or secret config.

```sh
node --test
python3 -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open `http://127.0.0.1:8080`. Use PublicNode for local testing if the Base public RPC rejects the local browser origin.

Sources: [Uniswap V3 deployment on Base](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments), [Aerodrome contracts](https://github.com/aerodrome-finance/contracts), [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses).
