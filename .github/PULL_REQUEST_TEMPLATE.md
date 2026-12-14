## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix
- [ ] New feature / gameplay enhancement
- [ ] Balance tuning
- [ ] Documentation / tooling

## Verification Checklist

- [ ] `npm run build` succeeds across `shared`, `server`, and `client`
- [ ] `npm run typecheck -w worker` passes
- [ ] `npm run test:sim` passes (RoomManager, BattleSimulation, and headless maze suites)
- [ ] If gameplay numbers or badges changed, ran `npm run bench:sim` to verify balance
- [ ] Updated documentation (`README.md`, `README.zh-CN.md`, etc.) if user-facing behavior changed
