"""The numbers behind the statistics demos on this site. Standard library only.

Run it with: python3 stats.py
"""
import math
import random
from statistics import NormalDist, mean

random.seed(1)  # the same numbers on every run


def percentile(values, p):
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, math.ceil(p * len(ordered)) - 1)]


def binomial(n, p):
    """Chance of 0, 1, 2 ... n successes in n tries."""
    return [math.comb(n, k) * p**k * (1 - p) ** (n - k) for k in range(n + 1)]


print("Averaging percentiles: two healthy servers and a sick one, simulated")
healthy_a = [random.lognormvariate(math.log(80), 0.35) for _ in range(9000)]
healthy_b = [random.lognormvariate(math.log(85), 0.35) for _ in range(9000)]
sick = [random.lognormvariate(math.log(900), 0.5) for _ in range(500)]
everyone = healthy_a + healthy_b + sick
p95s = [percentile(server, 0.95) for server in (healthy_a, healthy_b, sick)]
print("  P95 of each server:", [round(x) for x in p95s], "ms")
print("  average of those three:", round(mean(p95s)), "ms")
print("  all requests together: P95", round(percentile(everyone, 0.95)), "ms, P99", round(percentile(everyone, 0.99)), "ms, mean", round(mean(everyone)), "ms")


print("\nChance that a page meets at least one slow call, when 1% of calls are slow")
for calls in (1, 10, 20, 50, 69, 100):
    print(f"  {calls:>3} calls: {100 * (1 - 0.99**calls):.1f}%")


print("\nHow many answers per group before a change means anything (5% significance, 80% power)")
z = NormalDist().inv_cdf


def answers_needed(before, after):
    middle = (before + after) / 2
    noise = z(0.975) * math.sqrt(2 * middle * (1 - middle))
    signal = z(0.8) * math.sqrt(before * (1 - before) + after * (1 - after))
    return math.ceil(((noise + signal) / (after - before)) ** 2)


print("  to spot 20% becoming 25%:", answers_needed(0.20, 0.25))
print("  to spot 20% becoming 30%:", answers_needed(0.20, 0.30))
n = 50
chance = binomial(n, 0.2)
gap = math.ceil(0.05 * n)
false_alarm = sum(chance[i] * chance[j] for i in range(n + 1) for j in range(n + 1) if abs(i - j) >= gap)
print(f"  {n} answers per group, nothing changed: a gap of 5 points or more {100 * false_alarm:.0f}% of the time")


print("\nA model that copies its nearest example, on 200 questions with random answers")


def score(leaked):
    """Percent correct when this share of the test questions is also in the training data."""
    row = lambda: (random.random(), random.random(), random.random() < 0.5)
    test = [row() for _ in range(200)]
    training = [row() for _ in range(200)] + test[: int(200 * leaked)]
    nearest = lambda q: min(training, key=lambda r: (r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2)
    return sum(nearest(q)[2] == q[2] for q in test) / 2


for leaked in (0, 0.6, 1):
    print(f"  {leaked:.0%} leaked: {mean(score(leaked) for _ in range(60)):.1f}% correct, averaged over 60 runs")


print("\nBest score among N models that only guess, on 100 yes-or-no questions")
chance = binomial(100, 0.5)
for models in (1, 10, 100, 1000):
    below = previous = expected = 0
    for correct, p in enumerate(chance):
        below += p
        expected += correct * (below**models - previous)
        previous = below**models
    print(f"  best of {models:>4}: {expected:.1f}%")
at_least_62 = sum(chance[62:])
for models in (1, 200):
    print(f"  chance that the best of {models} reaches 62%: {100 * (1 - (1 - at_least_62) ** models):.1f}%")
