# Atlas launch plan

The new dashboard ships to the **beta group** on *Friday*. Owner: [[Priya]] · #work #launch

## Checklist
- [x] Freeze the API schema
- [x] Write the migration notes
- [ ] Record the 2-minute walkthrough
- [ ] Ping support about the FAQ

## Risks
> [!warning] The export job still times out on very large workspaces.

1. Cap exports at 50k rows for beta
2. Add a progress toast

```bash
mk doctor --json | jq '.power'
```

---
Next review: Thursday standup.
