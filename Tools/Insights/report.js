'use strict'
const printButton=document.querySelector('#print')
printButton.hidden=false
printButton.onclick=()=>window.print()

function initReport(){
  for(const group of document.querySelectorAll('.switch')){
    const controls=group.querySelectorAll('button')
    const views=group.closest('section,.panel').querySelectorAll('[data-view]')
    const states=new Set([...controls].map(button=>button.dataset.choice))
    group.hidden=false
    for(const button of controls){
      button.onclick=()=>{
        for(const other of controls)other.setAttribute('aria-pressed',String(other===button))
        for(const view of views){
          if(states.has(view.dataset.view))view.hidden=view.dataset.view!==button.dataset.choice
        }
      }
    }
  }

  for(const chart of document.querySelectorAll('.chart')){
    const bars=[...chart.querySelectorAll('.bar')]
    const output=chart.parentElement.querySelector('output')
    let current=bars.at(-1)
    function select(bar){
      current.tabIndex=-1
      current=bar
      current.tabIndex=0
      output.textContent=current.getAttribute('aria-label')
    }
    for(const [index,bar] of bars.entries()){
      bar.onpointerenter=bar.onclick=bar.onfocus=()=>select(bar)
      bar.onkeydown=event=>{
        const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:bars.length-1}[event.key]
        if(target===undefined)return
        event.preventDefault()
        bars[target]?.focus()
      }
    }
  }

}
initReport()

const links=[...document.querySelectorAll('nav a')]
function markSection(){
  const edge=document.querySelector('header').offsetHeight+32
  const index=links.findLastIndex(link=>document.querySelector(link.hash)?.getBoundingClientRect().top<=edge)
  for(const [i,link] of links.entries()){
    if(i===index)link.setAttribute('aria-current','location')
    else link.removeAttribute('aria-current')
  }
}
markSection()
window.addEventListener('scroll',markSection,{passive:true})
window.addEventListener('resize',markSection)
