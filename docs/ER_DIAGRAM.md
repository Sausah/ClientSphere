# ClientSphere – Database ER Diagram

```mermaid
erDiagram
    organizations ||--o{ users : "contains"
    organizations ||--o{ companies : "owns"
    organizations ||--o{ contacts : "owns"
    organizations ||--o{ leads : "owns"
    organizations ||--o{ pipelines : "configures"
    organizations ||--o{ opportunities : "tracks"
    organizations ||--o{ rag_documents : "isolates"
    organizations ||--o{ audit_logs : "records"

    users ||--o{ refresh_tokens : "rotates"
    users ||--o{ opportunity_teams : "participates"
    users ||--o{ tasks : "assigned_to"

    contacts }o--o{ companies : "contact_company_roles"
    pipelines ||--o{ pipeline_stages : "defines"
    pipeline_stages ||--o{ opportunities : "categorizes"
    opportunities ||--o{ opportunity_teams : "staffed_by"
    companies ||--o{ opportunities : "associated_with"
    contacts ||--o{ opportunities : "primary_contact"

    automation_rules ||--o{ automation_runs : "executes"
    integrations ||--o{ webhook_deliveries : "delivers"
```
