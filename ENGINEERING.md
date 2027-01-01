# Engineering

## Philosophy

We build Legible so that a small team can understand, build, and
evolve large systems without losing sight of how they work and why
they were designed that way.

### Simplicity and Elegance

Understand the problem from first principles.
Express the solution through as few concepts as the problem requires.

Choose precise names that reflect the meaning of each concept.
Every abstraction must justify the cognitive cost it introduces.

Simplicity, clarity, and elegance are independent criteria of quality.

### Domain First

Products own their domain, business rules, and policies.
Generic mechanisms belong in the framework, even when a single
product needs them today.

Every product should benefit from the engineering knowledge
accumulated while building the others.

### Research Before Abstraction

Study the problem, existing solutions, and real-world use cases
before designing an abstraction.

Identify what is fundamental, what varies independently, and which
differences matter.

Design the smallest abstraction that preserves those distinctions.

### Composition

Build small, orthogonal primitives that are independently useful,
understandable, and verifiable.

Compose them into higher-level capabilities. Let each consumer
depend on exactly what it needs.

Build the framework itself using the same public primitives
available to its consumers.

### Declarative by Default

Provide a coherent set of conventions and sensible defaults that
make the common case require minimal configuration.

Let consumers express intent declaratively and progressively take
control of behavior as their requirements evolve.

Allow individual mechanisms to be extended or replaced while
preserving the benefits of the surrounding system.

### Correctness by Construction

Design systems to make invalid states and operations impossible
wherever possible.

Establish shared guarantees once in the framework and let consumers
inherit them through the construction of its APIs.

Treat verifiability as a fundamental architectural concern.
Maximize correctness guarantees through complementary techniques,
including types, testing, simulation, and formal verification.

Make system behavior observable and continuously validate the
assumptions on which those guarantees depend.

### Automated Enforcement

Automate every engineering standard that can be objectively
verified, from the moment it is introduced.

Enforce each standard through the simplest reliable mechanism.
Verify the enforcement mechanisms themselves.

When a standard obstructs a better solution, revisit its purpose
and implementation before introducing an exception.
