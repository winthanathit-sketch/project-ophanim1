# Public sources used for note training

Checked 2026-12-24. These sources are used to verify concepts and response guidance, not copied as training text. They do not validate any customer or site-submitted data.

## Incident response

- NIST, [SP 800-61 Rev. 3: Incident Response Recommendations and Considerations for Cybersecurity Risk Management](https://csrc.nist.gov/pubs/sp/800/61/r3/final) — supports lifecycle-based preparation, detection, response and recovery guidance. Use the current NIST publication for the detailed process and organizational context.
- CISA, [Cybersecurity Incident and Vulnerability Response Playbooks](https://www.cisa.gov/sites/default/files/publications/Cybersecurity_Incident_Vulnerability_Response_Playbooks_508C.pdf) — supports structured incident handling and coordinated response. Follow the organization's own authority and procedures for operational decisions.

## Detection context for the synthetic training scenarios

- MITRE ATT&CK, [T1110.003: Password Spraying](https://attack.mitre.org/techniques/T1110/003/) — terminology and behavior context for password-spray alerts. A technique match alone does not establish successful authentication or compromise.
- MITRE ATT&CK, [T1621: Multi-Factor Authentication Request Generation](https://attack.mitre.org/techniques/T1621/) — terminology and behavior context for repeated MFA request alerts. Correlate with authentication outcomes and user confirmation.
- MITRE ATT&CK, [T1021.002: SMB/Windows Admin Shares](https://attack.mitre.org/techniques/T1021/002/) — terminology and behavior context for remote SMB/admin-share access. Approved administration can look similar; verify scope and outcomes.

These references inform the public, synthetic examples and note wording only. No customer records, real operational logs, or site-entered notes are sent to Gemini or added to repository knowledge.
