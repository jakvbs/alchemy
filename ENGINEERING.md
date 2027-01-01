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

## Design

Design is an iterative process of understanding a problem,
discovering its underlying concepts, and finding the simplest
structure that expresses them.

Revisit earlier assumptions whenever new evidence challenges them.

### Understand the Problem First

Start with a conversation. Interview the people who understand
the problem and the people affected by it.

Establish the underlying need, motivation, constraints, scope,
and observable criteria for success.

Develop a shared understanding by expressing the problem in your
own words. Adapt the depth of discovery and the need for explicit
confirmation to the scope, ambiguity, and consequences of the task.

### Explore Existing Knowledge

Investigate prior work, existing implementations, relevant
literature, and established approaches.

Look beyond the immediate domain. Seek analogous problems and
solutions across disciplines.

Identify the fundamental mechanisms behind each approach and
the assumptions under which it works.

Scale the depth of research to the complexity of the problem.

### Model Behavior Through Examples

Describe how the process unfolds in the real world.
Explore the desired behavior through concrete scenarios.

Vary individual conditions to uncover hidden assumptions,
boundary cases, failure modes, and invariants.

Use events, state machines, and simulations to explore behavior
that is difficult to understand through examples alone.

Turn the scenarios that define the intended behavior into
executable specifications as the design matures.

### Establish a Ubiquitous Language

Give each domain concept a precise name and meaning within
its context.

Use the same terminology consistently across conversations,
models, code, tests, and documentation.

Maintain a small glossary of terms that require shared
understanding. Encode meaningful distinctions in the type system
and enforce terminology through automated checks where practical.

### Discover Independent Concepts

Discover concepts by identifying independent purposes within
the behavior of the system.

Give each concept ownership of its state, operations, and
invariants. Make it understandable, executable, and verifiable
in isolation.

Enforce independence between concepts. Express all coordination
through explicit synchronizations.

Share identity types across product concepts that refer to the
same domain entities. Parameterize reusable framework concepts
over those identities.

Derive consistency requirements from domain invariants.
Prefer atomic coordination when the costs are comparable.
For eventual consistency, define acceptable delays and recovery
mechanisms.

Reconsider concept boundaries when two concepts routinely
require atomic changes to their state.

### Separate Architecture from Deployment

Start with a modular monolith.

Define logical boundaries independently of processes, storage,
and deployment topology.

Introduce distribution when a concrete requirement justifies
its complexity. Preserve domain semantics and verify the required
guarantees under the new failure modes.

### Preserve Program Theory

Keep the team capable of explaining how the system works,
why it was designed this way, which alternatives were considered,
and how it can evolve.

Maintain a single authoritative source for each piece of knowledge.
Derive or reference additional representations whenever possible.

Preserve significant decisions, their rationale, and their
trade-offs. Keep executable knowledge close to the implementation.

Proactively share discoveries that materially change the team's
understanding of the system. Explain their significance at natural
checkpoints and continue working whenever human input is unnecessary.
