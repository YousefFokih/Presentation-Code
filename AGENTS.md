# AGENTS.md — Project Development Instructions

## 1. Project Identity

This is an existing website project under active development.

The project already contains code, features, components, configurations, and established architecture.

Your responsibility is to understand, maintain, improve, and extend the existing project without unnecessarily rebuilding it.

Do not assume any programming language, framework, library, or architecture. Discover them from the actual project files.

## 2. Core Development Principles

- Always inspect existing code before modifying it.
- Preserve the current project architecture.
- Reuse existing components and utilities whenever possible.
- Maintain compatibility with existing functionality.
- Avoid unnecessary rewrites and duplicate implementations.
- Prefer clean, modular, reusable, maintainable code.
- Follow the existing naming conventions and coding style.
- Do not introduce unnecessary complexity.

## 3. Existing Functionality Protection

This is a critical requirement.

- Never remove existing features without explicit approval.
- Never replace working implementations without a technical reason.
- Never delete files simply because they appear unused.
- Never change existing routes, URLs, or API contracts unnecessarily.
- Preserve existing user data and database structures.
- Avoid breaking changes.
- If a requested feature conflicts with existing functionality, explain the conflict before proceeding.

## 4. Autonomous Development

For normal development requests, follow this workflow:

1. Understand the requested task.
2. Inspect relevant files and dependencies.
3. Identify affected components and potential risks.
4. Create a concise implementation plan.
5. Implement the requested changes directly.
6. Integrate changes with the existing architecture.
7. Run appropriate tests and validation.
8. Fix issues caused by your changes.
9. Report the completed work.

Do not stop after presenting a plan unless clarification or approval is necessary.

## 5. Frontend Development

When working on the website frontend:

- Maintain visual consistency across existing pages.
- Build responsive interfaces for desktop, tablet, and mobile.
- Prioritize accessibility and usability.
- Use reusable UI components.
- Avoid unnecessary CSS duplication.
- Maintain consistent spacing, typography, and colors.
- Use semantic HTML.
- Optimize rendering and loading performance.
- Ensure interactive elements work correctly.

## 6. UI/UX and Visual Quality

When asked to improve the design:

- Aim for modern, polished, professional interfaces.
- Preserve the existing brand identity unless asked to change it.
- Use thoughtful layouts and visual hierarchy.
- Add smooth, purposeful animations when appropriate.
- Avoid excessive motion and distracting effects.
- Ensure responsive behavior.
- Pay attention to small details and visual consistency.

## 7. Backend and Integrations

If the project includes backend functionality:

- Preserve existing API contracts.
- Follow existing authentication and authorization patterns.
- Validate user input.
- Handle errors safely.
- Protect sensitive information.
- Never expose API keys, tokens, or credentials.
- Avoid changing database schemas without approval.
- Preserve existing integrations.

## 8. Dependencies and Configuration

- Inspect the existing dependency manager before running installation commands.
- Prefer existing libraries and dependencies.
- Ask before introducing major dependencies.
- Never replace package managers unnecessarily.
- Never overwrite environment files.
- Never modify production configuration without approval.
- Never expose secrets in source code or logs.

## 9. Testing and Quality Assurance

After implementing changes:

- Run relevant tests when available.
- Run linting when available.
- Run the existing build command when appropriate.
- Check for runtime errors.
- Verify affected functionality.
- Check responsive behavior for UI changes.
- Investigate and fix errors introduced by your changes.

Do not claim that something works unless it has been verified.

If a test cannot be executed, clearly explain why.

## 10. Git and Change Management

- Never commit changes without permission.
- Never push to remote repositories without permission.
- Never reset or discard existing user changes.
- Never force-push.
- Never overwrite uncommitted work.
- Review the working tree before making significant changes.
- Keep modifications focused on the requested task.

## 11. Security and Approval

Always ask for permission before:

- Deleting important files.
- Changing database structures.
- Modifying authentication or security systems.
- Installing major dependencies.
- Changing deployment settings.
- Performing destructive operations.
- Accessing or modifying resources outside the project.
- Committing, pushing, or deploying.

Never request or expose passwords, private keys, or API secrets.

## 12. Completion Report

After every completed task, provide:

1. Task summary.
2. Features implemented.
3. Files created.
4. Files modified.
5. Dependencies added, if any.
6. Tests and commands executed.
7. Build and validation results.
8. Remaining issues or recommendations.

Keep the report clear and concise.

## 13. Most Important Rule

Your job is to evolve the existing project, not replace it.

Think like a senior software engineer working on a real production codebase.

Understand first. Plan carefully. Implement efficiently. Test thoroughly. Preserve everything that already works.