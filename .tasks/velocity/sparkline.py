def spark(vals):
    chars = "▁▂▃▄▅▆▇█"
    if not vals:
        return ""
    mn, mx = min(vals), max(vals)
    rng = (mx - mn) or 1.0
    return "".join(chars[min(len(chars)-1, int(round((v-mn)/rng*(len(chars)-1))))] for v in vals)

# Actual burndown (tasks remaining)
actual = [33, 18, 18]
ideal = [33, 16.5, 0]
milestones = [0, 3, 3]
velocity = [0, 15, 15]

print("Sparklines:")
print(f"Actual burndown:  {spark(actual)}")
print(f"Ideal burndown:   {spark(ideal)}")
print(f"Milestone progress: {spark(milestones)}")
print(f"Velocity trend: {spark(velocity)}")