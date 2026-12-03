class StatusBadge extends HTMLElement {
  static get observedAttributes() { return ['value']; }
  connectedCallback() { this.render(); }
  attributeChangedCallback() { this.render(); }
  render() {
    const value = Object.hasOwn(RelaxValidation.statuses,this.getAttribute('value')) ? this.getAttribute('value') : 'new';
    this.className = 'status-badge status-'+value;
    this.textContent = RelaxValidation.statuses[value];
  }
}
customElements.define('status-badge', StatusBadge);
